import { MAX_ALONE, needsWith, type Manifest, type NeedDecl } from './manifest.ts';
import {
	DURATIONS,
	WEEKDAY_ASKS,
	type BinOp,
	type Expr,
	type Kind,
	type NowStmt,
	type Order
} from './now.ts';
import { dayName } from 'comun/agenda.ts';

/**
 * An order evaluated (#711, phase 5): its collections read from the host, its questions to the AI
 * asked (a loop's, all in one), and what it would do, as a plan: nothing is done here. Each effect
 * on its records, done alone or offered for a yes (`supervised`): inside `supervised`, not
 * autonomous in the manifest, or on more than `MAX_ALONE` records at once.
 */

/** A record as the host gives it: its kind, its id (to act on it later), its fields. */
export interface Rec {
	record: string;
	id: string;
	fields: Record<string, unknown>;
}

export type AskAs = 'yes_no' | 'number' | 'choice';

export interface Host {
	read(collection: string, args: Record<string, unknown>): Promise<Rec[]>;
	/**
	 * Several questions in one request: each its text and what it is about (its fields that may go
	 * to the AI, only). Each answer of its kind, or null if not answered.
	 */
	askMany(
		questions: { question: string; about: Rec | null }[],
		as: AskAs,
		choices: string[]
	): Promise<(boolean | number | string | null)[]>;
	/** The family's day (`YYYY-MM-DD`), for `today`; without it, the day in UTC. */
	today?(): string;
	/** The family's moment now (#742), «YYYY-MM-DD HH:MM», for `Time.now`; without it, the process's. */
	now?(): string;
}

/**
 * Records an effect was left without, for lacking what it needs (`NeedDecl`): said by the host
 * with the need's words, never tried.
 */
export interface LeftOut {
	effect: string;
	args: Record<string, unknown>;
	need: NeedDecl;
	targets: Rec[];
}

export interface PlannedEffect {
	effect: string;
	/** The records it acts on (none: an effect without one, as a notice). */
	targets: Rec[];
	args: Record<string, unknown>;
	supervised: boolean;
	/** Offered for a yes because the AI or something from outside chose it (`FROM`). */
	decidedBy?: From[];
}

/** Why an order stopped: something not known (nil where a value was needed), or the AI. */
export class RunError extends Error {
	constructor(
		/** `refused`: it would send what may not go there (the family's data out, a private field to the AI). */
		readonly kind: 'unknown' | 'ai_failed' | 'refused',
		why: string
	) {
		super(why);
	}
}

/** A hash (#744) is a `Map`: its keys as they are (a number, a day), in the order first seen. */
type Val = string | number | boolean | null | Rec | Val[] | Map<Val, Val>;
const isRec = (v: unknown): v is Rec =>
	!!v && typeof v === 'object' && !Array.isArray(v) && 'record' in v && 'id' in v;

/**
 * Where a value comes from (#711, CaMeL's idea): bits, joined as values mix. None, written in the
 * order itself. The family's data that may go to the AI (`toAi`), the family's that may not, an
 * AI's answer (`ask`), what came from outside Seilide (an `outside` record's fields), and the
 * family's that may leave it (`mayLeave`: a public catalogue's id, as a Steam game's).
 */
export const FROM = { family: 1, private: 2, ai: 4, outside: 8, shared: 16 } as const;
export type From = keyof typeof FROM;
/** A value and where it comes from: a list, from all it holds and what chose them. */
interface T {
	v: Val;
	o: number;
}
const said = (o: number) => (Object.keys(FROM) as From[]).filter((k) => o & FROM[k]);
/** Family data, of either kind: never out of Seilide. */
const FAMILY = FROM.family | FROM.private;
/** Not decided by the family nor by the order: a delicate argument then waits for a yes. */
const UNSURE = FROM.ai | FROM.outside;

/** A placeholder while a loop's questions are gathered: never a value of its own. */
const ASKING = Symbol('asking');

/**
 * The names around a value, as the language has them: each given once and never changed, so each
 * block only adds its own on top of the one around it (nothing copied, nothing shared to step on).
 * The items of a `map` each have theirs, and may be worked out at once.
 */
type Env = { name: string; value: T; up: Env } | null;

interface Ctx {
	/** In a block's first pass, its question; in the second, its answer. */
	ask?: (q: string, about: Rec | null) => T | typeof ASKING;
	env: Env;
}

/** Reads from the host at once in one order, at most (#711): the rest wait for a free one. */
export const READS_AT_ONCE = 4;

export async function runOrder(order: Order, m: Manifest, host: Host) {
	const effects: PlannedEffect[] = [];
	const left: LeftOut[] = [];
	/** What the order comes to (`return`), with where it came from: for whoever runs it. */
	let returned: T | null = null;
	/** What `puts` said (#743), each a line of the answer. */
	const lines: T[] = [];
	/** The order's reads, through one queue: nested blocks never ask more at once. */
	const reading = limiter(READS_AT_ONCE);
	const lookup = (name: string, ctx: Ctx) => {
		for (let e = ctx.env; e; e = e.up) if (e.name === name) return e.value;
		throw new RunError('unknown', `\`${name}\` has no value`);
	};
	const T0 = (v: Val, o = 0): T => ({ v, o });
	/** The family's moment now (#742): with its day as `today` says it. */
	const nowOf = () => {
		const now = host.now?.() ?? momentOf(new Date());
		const today = host.today?.();
		return today && today !== now.slice(0, 10) ? `${today} ${now.slice(11, 16)}` : now;
	};
	const withName = (env: Env, name: string, value: T): Env => ({ name, value, up: env });
	/** A block's names: `|x|` the item; `|k, v|` (#744), a pair's key and value. */
	const named = (env: Env, param: string, param2: string | undefined, item: T): Env => {
		if (param2 === undefined) return withName(env, param, item);
		const [k, v] = Array.isArray(item.v) ? item.v : [null, null];
		return withName(withName(env, param, T0(k ?? null, item.o)), param2, T0(v ?? null, item.o));
	};
	const unknown: (what: string) => never = (what) => {
		throw new RunError('unknown', `${what} is not known`);
	};
	const bool = (v: Val, what: string) => {
		if (v === null) unknown(what);
		return v === true;
	};
	/** A record's field: the family's (`toAi` or not), or from outside. */
	const fieldFrom = (r: Rec, field: string) => {
		const d = m.records[r.record];
		if (d?.outside) return FROM.outside;
		return d?.fields[field]?.toAi ? FROM.family : FROM.private;
	};
	/** A field that may leave: what chose its record does not stick (only the family's own ids). */
	const mayLeave = (r: Rec, field: string) =>
		!m.records[r.record]?.outside && m.records[r.record]?.fields[field]?.mayLeave === true;
	/** Never to the AI in a question's words: what may not go to it, nor what came from outside. */
	const question = (q: T) => {
		if (q.o & FROM.private)
			throw new RunError('refused', 'a question to the AI has data that may not go to it');
		if (q.o & FROM.outside)
			throw new RunError(
				'refused',
				'what came from outside goes to the AI only as `about:`, not in the question'
			);
		return String(q.v);
	};

	const asks = async (
		e: Expr & { k: 'call' },
		list: { question: string; about: Rec | null }[],
		ctx: Ctx
	) => {
		const as = (e.kw.as as { v: AskAs }).v;
		const choices = e.kw.choices ? ((await value(e.kw.choices, ctx)).v as string[]) : [];
		try {
			return await host.askMany(list, as, choices);
		} catch (error) {
			throw new RunError(
				'ai_failed',
				`the AI did not answer (${error instanceof Error ? error.message : error})`
			);
		}
	};

	const value = async (e: Expr, ctx: Ctx): Promise<T> => {
		switch (e.k) {
			case 'lit':
				return T0(e.v);
			case 'str': {
				let s = '';
				let o = 0;
				for (const p of e.parts) {
					if (typeof p === 'string') s += p;
					else {
						const { v, o: from } = await value(p, ctx);
						o |= from | (isRec(v) ? FROM.family : 0);
						// As Ruby: nil is put in as nothing.
						s += v === null ? '' : written(v, p.ty);
					}
				}
				return T0(s, o);
			}
			case 'list': {
				const items = await Promise.all(e.items.map((x) => value(x, ctx)));
				return T0(
					items.map((x) => x.v),
					items.reduce((o, x) => o | x.o, 0)
				);
			}
			case 'var':
				// The day the order runs: written in the order, as a literal is.
				if (e.name === 'today') return T0(host.today?.() ?? new Date().toISOString().slice(0, 10));
				if (e.name === 'Time.now') return T0(nowOf());
				return lookup(e.name, ctx);
			case 'field':
			case 'method': {
				const of = await value(e.of, ctx);
				// Rails' `present?` and `blank?` (#743): not nil nor empty («», []).
				if (e.name === 'present?' || e.name === 'blank?') {
					const full =
						of.v !== null &&
						!(typeof of.v === 'string' && !of.v.trim()) &&
						!(Array.isArray(of.v) && !of.v.length) &&
						!(of.v instanceof Map && !of.v.size);
					return T0(e.name === 'present?' ? full : !full, of.o);
				}
				// After `&.` (#743): nil gives nil.
				if (of.v === null && e.safe) return T0(null, of.o);
				if (of.v === null) unknown(`what has \`${e.name}\``);
				if (of.v instanceof Map) return hashMethod(e, of as T & { v: Map<Val, Val> }, ctx);
				if (Array.isArray(of.v)) return listMethod(e, of as T & { v: Val[] }, ctx);
				if (isRec(of.v))
					return T0(
						(of.v.fields[e.name] ?? null) as Val,
						mayLeave(of.v, e.name) ? FROM.shared : of.o | fieldFrom(of.v, e.name)
					);
				// A number's, a day's, a moment's or a duration's own (#742), as the check found it.
				const now = nowOf();
				// `between?(a, b)` (#742): its ends included; any of them nil, not known.
				if (e.name === 'between?' && e.k === 'method' && e.args.length === 2) {
					const [lo, hi] = await Promise.all(e.args.map((x) => value(x, ctx)));
					const o = of.o | lo!.o | hi!.o;
					if (lo!.v === null || hi!.v === null) return T0(null, o);
					return T0(compare(of.v, lo!.v) >= 0 && compare(of.v, hi!.v) <= 0, o);
				}
				// With what they take (#743): `clamp(0, 10)`, `split(",")`, `truncate(80)`.
				if (e.k === 'method' && typeof of.v === 'number' && e.name === 'clamp') {
					const [lo, hi] = await Promise.all(e.args.map((x) => value(x, ctx)));
					return T0(Math.min(Number(hi!.v), Math.max(Number(lo!.v), of.v)), of.o | lo!.o | hi!.o);
				}
				if (typeof of.v === 'string' && e.name === 'split') {
					const sep = e.k === 'method' && e.args[0] ? await value(e.args[0], ctx) : null;
					const parts =
						sep && sep.v !== null && sep.v !== ''
							? of.v.split(String(sep.v))
							: of.v.trim().split(/\s+/);
					return T0(parts.map((p) => p.trim()).filter(Boolean), of.o | (sep?.o ?? 0));
				}
				if (e.k === 'method' && typeof of.v === 'string' && e.name === 'truncate') {
					const n = await value(e.args[0]!, ctx);
					const most = Math.max(1, Math.floor(Number(n.v) || 0));
					return T0(
						of.v.length <= most ? of.v : `${of.v.slice(0, most - 1).trimEnd()}…`,
						of.o | n.o
					);
				}
				const own = ownOf(e.name, e.of.ty, of.v, now);
				if (own !== undefined) return T0(own, of.o);
				if (e.name === 'round' && e.k === 'method') {
					if (of.v === null) return T0(null, of.o);
					const d = e.args[0] ? await value(e.args[0], ctx) : T0(0);
					const p = 10 ** Math.max(0, Math.min(6, Number(d.v) || 0));
					return T0(Math.round(Number(of.v) * p) / p, of.o | d.o);
				}
				if (
					typeof of.v === 'string' &&
					(e.name === 'start_with?' || e.name === 'end_with?') &&
					e.k === 'method'
				) {
					const w = await value(e.args[0]!, ctx);
					if (w.v === null) return T0(null, of.o | w.o);
					const [a, b] = [of.v.toLowerCase(), String(w.v).toLowerCase()];
					return T0(e.name === 'start_with?' ? a.startsWith(b) : a.endsWith(b), of.o | w.o);
				}
				if (typeof of.v === 'string' && e.name === 'include?' && e.k === 'method') {
					const w = await value(e.args[0]!, ctx);
					return T0(
						w.v === null ? null : of.v.toLowerCase().includes(String(w.v).toLowerCase()),
						of.o | w.o
					);
				}
				throw new RunError('unknown', `no \`${e.name}\``);
			}
			case 'call': {
				if (e.name === 'ask') {
					const q = await value(e.args[0]!, ctx);
					const about = e.kw.about ? await value(e.kw.about, ctx) : T0(null);
					const text = question(q);
					// The answer: the AI's, and of what it was asked about.
					const from = FROM.ai | q.o | about.o;
					if (ctx.ask) {
						const got = ctx.ask(text, about.v as Rec | null);
						return got === ASKING ? (got as unknown as T) : T0(got.v, got.o | from);
					}
					const [got] = await asks(e, [{ question: text, about: about.v as Rec | null }], ctx);
					return T0(got ?? null, from);
				}
				const c = m.collections[e.name]!;
				const args: Record<string, unknown> = {};
				let o = 0;
				for (const [k, v] of Object.entries(e.kw)) {
					const a = await value(v, ctx);
					// Asked of another place (the collection, or this argument, as a town to look up):
					// nothing of the family's in it, nor what the AI said.
					if ((m.records[c.of]?.outside || c.args[k]?.leaves) && a.o & (FAMILY | FROM.ai))
						throw new RunError(
							'refused',
							`\`${e.name}\` asks outside Seilide: its \`${k}\` cannot carry the family’s data`
						);
					args[k] = a.v;
					o |= a.o;
				}
				const got = await reading(() => host.read(e.name, args));
				// Which ones: chosen by its arguments; what they hold, by each field (`fieldFrom`).
				return T0(got.slice(0, c.max), o);
			}
			case 'index': {
				// `x[k]` (#744): which one, chosen by its key too.
				const of = await value(e.of, ctx);
				const key = await value(e.key, ctx);
				if ((of as unknown) === ASKING || (key as unknown) === ASKING)
					return ASKING as unknown as T;
				const o = of.o | key.o;
				if (of.v === null) unknown('what has `[…]`');
				if (key.v === null) return T0(null, o);
				if (of.v instanceof Map) return T0(of.v.get(key.v) ?? null, o);
				if (!Array.isArray(of.v)) return T0(null, o);
				return T0(of.v.at(Math.trunc(Number(key.v))) ?? null, o);
			}
			case 'bin': {
				// `x || "por defecto"` (#743): the first that is not nil nor false; which one, from `a`.
				if (e.op === 'or' && e.value) {
					const a = await value(e.a, ctx);
					if (a.v !== null && a.v !== false) return a;
					const b = await value(e.b, ctx);
					return T0(b.v, a.o | b.o);
				}
				if (e.op === 'and' || e.op === 'or') {
					const a = await value(e.a, ctx);
					if (e.op === 'and' && a.v === false) return a;
					if (e.op === 'or' && a.v === true) return a;
					const b = await value(e.b, ctx);
					const o = a.o | b.o;
					if (e.op === 'and')
						return T0(
							a.v === null || b.v === null
								? b.v === false
									? false
									: null
								: a.v === true && b.v === true,
							o
						);
					return T0(a.v === null || b.v === null ? (b.v === true ? true : null) : b.v === true, o);
				}
				const a = await value(e.a, ctx);
				const b = await value(e.b, ctx);
				if ((a as unknown) === ASKING || (b as unknown) === ASKING) return ASKING as unknown as T;
				if (['+', '-', '*', '/', '%'].includes(e.op)) {
					// Moments and durations (#742): what the check found them to be.
					const kinds = [e.a.ty, e.b.ty];
					if (kinds.some((k) => k === 'moment' || k === 'duration' || k === 'days'))
						return timed(e.op, a, b, e.a.ty, e.b.ty, e.ty);
					return arithmetic(e.op, a, b);
				}
				const o = a.o | b.o | (isRec(a.v) || isRec(b.v) ? FROM.family : 0);
				// nil compared with nil: whether it is none; with a value, not known.
				if (a.v === null || b.v === null) {
					if (e.op === '==' || e.op === '!=') {
						if (e.a.k === 'lit' || e.b.k === 'lit') return T0((a.v === b.v) === (e.op === '=='), o);
					}
					return T0(null, o);
				}
				const x = isRec(a.v) ? a.v.id : a.v;
				const y = isRec(b.v) ? b.v.id : b.v;
				switch (e.op) {
					case '==':
						return T0(x === y, o);
					case '!=':
						return T0(x !== y, o);
					case '<':
						return T0(x < y, o);
					case '>':
						return T0(x > y, o);
					case '<=':
						return T0(x <= y, o);
					case '>=':
						return T0(x >= y, o);
				}
				break;
			}
			case 'seq': {
				// Its names, one after another, each seen by the next and by its value.
				let env = ctx.env;
				for (const l of e.lets) {
					const v = await value(l.value, { ...ctx, env });
					if ((v as unknown) === ASKING) return ASKING as unknown as T;
					env = withName(env, l.name, v);
				}
				return value(e.value, { ...ctx, env });
			}
			case 'ifx': {
				const c = await value(e.cond, ctx);
				if ((c as unknown) === ASKING) return ASKING as unknown as T;
				const yes = bool(c.v, 'what the `if` looks at');
				const branch = yes ? e.then : e.else;
				const got = branch ? await value(branch, ctx) : T0(null);
				if ((got as unknown) === ASKING) return ASKING as unknown as T;
				// Which branch, chosen by its condition: the value carries where that came from too.
				return T0(got.v, got.o | c.o);
			}
			case 'not': {
				const a = await value(e.a, ctx);
				if ((a as unknown) === ASKING) return ASKING as unknown as T;
				return T0(a.v === null ? null : !a.v, a.o);
			}
		}
		return T0(null);
	};

	/** A block's value for each item; its question to the AI, if any, asked once for all of them. */
	const eachValue = async (e: Expr & { k: 'method' }, items: T & { v: Val[] }, ctx: Ctx) => {
		const block = e.block!;
		const body = (block.body[0] as NowStmt & { k: 'expr' }).e;
		// Each item: from where the list is, as a list has one origin for all it holds.
		// Its variable, its own: all the items at once (their reads through the order's queue).
		const on = (item: Val, c: Ctx) =>
			value(body, { ...c, env: named(c.env, block.param, block.param2, T0(item, items.o)) });
		const askIn = findAsk(body);
		if (!askIn) return Promise.all(items.v.map((x) => on(x, ctx)));
		// First, the questions; then the answers, each its own.
		const asked = await Promise.all(
			items.v.map(async (item) => {
				let q: { question: string; about: Rec | null } | null = null;
				await on(item, {
					...ctx,
					ask: (question, about) => {
						q = { question, about };
						return ASKING;
					}
				}).catch((error) => {
					// What may not go to the AI: never asked, the whole order stops.
					if (error instanceof RunError && error.kind === 'refused') throw error;
					return null;
				});
				return q as { question: string; about: Rec | null } | null;
			})
		);
		const list = asked.filter((x) => x !== null);
		const answers = list.length ? await asks(askIn, list, ctx) : [];
		// Each item's answer, by its place among those asked.
		const answerOf: (Val | null)[] = [];
		let n = 0;
		for (const q of asked) answerOf.push(q ? (answers[n++] ?? null) : null);
		return Promise.all(items.v.map((item, i) => on(item, { ...ctx, ask: () => T0(answerOf[i]!) })));
	};

	/** `+ - * /`, as the check let them: on numbers, texts (`+`) and days. nil, or ÷ 0: nil. */
	const arithmetic = (op: BinOp, a: T, b: T): T => {
		const o = a.o | b.o;
		if (a.v === null || b.v === null) return T0(null, o);
		if (typeof a.v === 'number' && typeof b.v === 'number') {
			if ((op === '/' || op === '%') && b.v === 0) return T0(null, o);
			return T0(
				op === '+'
					? a.v + b.v
					: op === '-'
						? a.v - b.v
						: op === '*'
							? a.v * b.v
							: op === '%'
								? // As Ruby: the sign of what divides.
									((a.v % b.v) + b.v) % b.v
								: a.v / b.v,
				o
			);
		}
		if (typeof a.v === 'string' && typeof b.v === 'number')
			return T0(addDays(a.v, op === '-' ? -b.v : b.v), o);
		if (typeof a.v === 'string' && typeof b.v === 'string')
			return T0(op === '-' ? daysBetween(b.v, a.v) : a.v + b.v, o);
		throw new RunError('unknown', `cannot \`${op}\` those`);
	};

	const listMethod = async (
		e: Expr & { k: 'field' | 'method' },
		of: T & { v: Val[] },
		ctx: Ctx
	): Promise<T> => {
		const joined = (list: T[]) => list.reduce((o, x) => o | x.o, of.o);
		switch (e.name) {
			case 'count':
				if (e.k === 'method' && e.block) {
					const got = await eachValue(e, of, ctx);
					return T0(got.filter((x) => x.v === true).length, joined(got));
				}
				if (e.k === 'method' && e.args[0]) {
					const w = await value(e.args[0], ctx);
					const key = (v: Val) => (isRec(v) ? `r:${v.record}:${v.id}` : JSON.stringify(v));
					return T0(of.v.filter((v) => key(v) === key(w.v)).length, of.o | w.o);
				}
				return T0(of.v.length, of.o);
			case 'first':
			case 'last': {
				const n = e.k === 'method' && e.args[0] ? await value(e.args[0], ctx) : null;
				if (!n) return T0((e.name === 'first' ? of.v[0] : of.v.at(-1)) ?? null, of.o);
				const many = Math.max(0, Math.floor(Number(n.v) || 0));
				return T0(
					e.name === 'first' ? of.v.slice(0, many) : many ? of.v.slice(-many) : [],
					of.o | n.o
				);
			}
			case 'sum': {
				const got =
					e.k === 'method' && e.block ? await eachValue(e, of, ctx) : of.v.map((v) => T0(v, of.o));
				// One not known: the sum is not known either.
				if (got.some((x) => x.v === null)) return T0(null, joined(got));
				return T0(
					got.reduce((n, x) => n + Number(x.v), 0),
					joined(got)
				);
			}
			case 'min':
			case 'max': {
				const known = of.v.filter((v) => v !== null);
				const sorted = [...known].sort(compare);
				// `max(3)`: the three greatest, the greatest first.
				if (e.k === 'method' && e.args[0]) {
					const n = await value(e.args[0], ctx);
					const many = Math.max(0, Math.floor(Number(n.v) || 0));
					return T0((e.name === 'min' ? sorted : sorted.reverse()).slice(0, many), of.o | n.o);
				}
				if (!known.length) return T0(null, of.o);
				return T0((e.name === 'min' ? sorted[0] : sorted.at(-1))!, of.o);
			}
			case 'sort':
				return T0(
					[...of.v].sort((x, y) => (x === null ? 1 : y === null ? -1 : compare(x, y))),
					of.o
				);
			case 'reverse':
				return T0([...of.v].reverse(), of.o);
			case 'size':
			case 'length':
				return T0(of.v.length, of.o);
			case 'compact':
				return T0(
					of.v.filter((v) => v !== null),
					of.o
				);
			case 'take':
			case 'drop': {
				const n = await value((e as Expr & { k: 'method' }).args[0]!, ctx);
				const many = Math.max(0, Math.floor(Number(n.v) || 0));
				return T0(e.name === 'take' ? of.v.slice(0, many) : of.v.slice(many), of.o | n.o);
			}
			case 'sample':
				return T0(of.v.length ? of.v[Math.floor(Math.random() * of.v.length)]! : null, of.o);
			case 'flat_map': {
				const got = await eachValue(e as Expr & { k: 'method' }, of, ctx);
				return T0(
					got.flatMap((x) => (Array.isArray(x.v) ? x.v : [])),
					joined(got)
				);
			}
			case 'uniq': {
				// Records by which one; the rest by their value.
				const seen = new Set<string>();
				return T0(
					of.v.filter((v) => {
						const key = isRec(v) ? `r:${v.record}:${v.id}` : JSON.stringify(v);
						if (seen.has(key)) return false;
						seen.add(key);
						return true;
					}),
					of.o
				);
			}
			case 'min_by':
			case 'max_by':
			case 'sort_by': {
				const keys = await eachValue(e as Expr & { k: 'method' }, of, ctx);
				// In order by each one's key; one not known, last. The order comes from the keys too.
				const order = of.v
					.map((v, i) => ({ v, key: keys[i]!.v }))
					.sort((x, y) => (x.key === null ? 1 : y.key === null ? -1 : compare(x.key, y.key)));
				const o = joined(keys);
				if (e.name === 'sort_by')
					return T0(
						order.map((x) => x.v),
						o
					);
				const known = order.filter((x) => x.key !== null);
				if (!known.length) return T0(null, o);
				return T0((e.name === 'min_by' ? known[0] : known.at(-1))!.v, o);
			}
			case 'tally': {
				// How many of each (#744), in the order first seen; nil, not counted.
				const h = new Map<Val, Val>();
				for (const v of of.v) if (v !== null) h.set(v, Number(h.get(v) ?? 0) + 1);
				return T0(h, of.o);
			}
			case 'group_by': {
				const keys = await eachValue(e as Expr & { k: 'method' }, of, ctx);
				const h = new Map<Val, Val>();
				of.v.forEach((v, i) => {
					const k = keys[i]!.v;
					const group = (h.get(k) as Val[] | undefined) ?? [];
					group.push(v);
					h.set(k, group);
				});
				// Which goes where: chosen by each one's key.
				return T0(h, joined(keys));
			}
			case 'to_h':
				// Pairs back to a hash: a key seen again, its last value (as Ruby).
				return T0(
					new Map(of.v.filter(Array.isArray).map((p) => [p[0] ?? null, p[1] ?? null])),
					of.o
				);
			case 'empty?':
				return T0(of.v.length === 0, of.o);
			case 'any?':
				if (e.k === 'method' && e.block) {
					const got = await eachValue(e, of, ctx);
					return T0(
						got.some((x) => x.v === true),
						joined(got)
					);
				}
				return T0(of.v.length > 0, of.o);
			case 'join': {
				const sep = e.k === 'method' && e.args[0] ? await value(e.args[0], ctx) : T0(', ');
				return T0(
					of.v
						.filter((x) => x !== null)
						.map(asText)
						.join(String(sep.v)),
					of.o | sep.o
				);
			}
			case 'map':
			case 'collect': {
				const got = await eachValue(e as Expr & { k: 'method' }, of, ctx);
				return T0(
					got.map((x) => x.v),
					joined(got)
				);
			}
			case 'select':
			case 'reject': {
				// Which stay: decided by what each answer comes from.
				const keep = await eachValue(e as Expr & { k: 'method' }, of, ctx);
				// Not known for one: left out (of both), and said so where the plan is offered.
				const stays = e.name === 'select';
				return T0(
					of.v.filter((_, i) => keep[i]!.v === stays),
					joined(keep)
				);
			}
			case 'find': {
				const got = await eachValue(e as Expr & { k: 'method' }, of, ctx);
				const i = got.findIndex((x) => x.v === true);
				// Which one: chosen by the answers up to it (the rest were not looked at, as Ruby).
				return T0(i < 0 ? null : of.v[i]!, joined(i < 0 ? got : got.slice(0, i + 1)));
			}
			case 'all?':
			case 'none?': {
				const got = await eachValue(e as Expr & { k: 'method' }, of, ctx);
				// One that decides it (a no for `all?`, a yes for `none?`); else one not known: nil.
				const decides = e.name === 'none?';
				if (got.some((x) => x.v === decides)) return T0(false, joined(got));
				return T0(got.some((x) => x.v === null) ? null : true, joined(got));
			}
			case 'include?': {
				const w = await value((e as Expr & { k: 'method' }).args[0]!, ctx);
				if (w.v === null) return T0(null, of.o | w.o);
				const same = (x: Val) =>
					typeof x === 'string' && typeof w.v === 'string'
						? x.toLowerCase() === w.v.toLowerCase()
						: x === w.v;
				return T0(of.v.some(same), of.o | w.o);
			}
		}
		throw new RunError('unknown', `a list has no \`${e.name}\``);
	};

	/**
	 * A hash's (#744): its own here; the rest as a list of its pairs (Ruby's Enumerable), `select`
	 * and `reject` a hash again.
	 */
	const hashMethod = async (
		e: Expr & { k: 'field' | 'method' },
		of: T & { v: Map<Val, Val> },
		ctx: Ctx
	): Promise<T> => {
		switch (e.name) {
			case 'keys':
				return T0([...of.v.keys()], of.o);
			case 'values':
				return T0([...of.v.values()], of.o);
			case 'to_h':
				return of;
			case 'key?':
			case 'has_key?':
			case 'include?': {
				const k = await value((e as Expr & { k: 'method' }).args[0]!, ctx);
				return T0(k.v === null ? null : of.v.has(k.v), of.o | k.o);
			}
			case 'transform_values': {
				const values = T0([...of.v.values()], of.o) as T & { v: Val[] };
				const got = await eachValue(e as Expr & { k: 'method' }, values, ctx);
				const keys = [...of.v.keys()];
				return T0(
					new Map(keys.map((k, i) => [k, got[i]!.v])),
					got.reduce((o, x) => o | x.o, of.o)
				);
			}
		}
		const pairs = T0(
			[...of.v].map(([k, v]) => [k, v]),
			of.o
		) as T & { v: Val[] };
		const got = await listMethod(e, pairs, ctx);
		if ((e.name === 'select' || e.name === 'reject') && Array.isArray(got.v))
			return T0(new Map((got.v as Val[][]).map((p) => [p[0]!, p[1]!])), got.o);
		return got;
	};

	/**
	 * An effect planned: a delicate argument (or a delicate effect's records) chosen by the AI or
	 * from outside waits for a yes; an argument that leaves Seilide never carries the family's
	 * data nor what the AI said. `pc`, where the steps around it come from (an `if`, a loop).
	 */
	const plan = (
		name: string,
		targets: T | null,
		args: Record<string, T>,
		inSupervised: boolean,
		loop: number,
		pc: number
	) => {
		const d = m.effects[name]!;
		let recs = targets ? (Array.isArray(targets.v) ? targets.v : [targets.v]).filter(isRec) : [];
		// Those without what it needs: out of it, to be said.
		const values = Object.fromEntries(Object.entries(args).map(([k, a]) => [k, a.v]));
		for (const need of needsWith(d, values)) {
			const lacking = recs.filter((r) => r.fields[need.field] == null);
			if (!lacking.length) continue;
			// A loop's, one by one: together, each once.
			let same = left.find(
				(l) =>
					l.effect === name && l.need === need && JSON.stringify(l.args) === JSON.stringify(values)
			);
			if (!same) left.push((same = { effect: name, args: values, need, targets: [] }));
			for (const r of lacking)
				if (!same.targets.some((t) => t.record === r.record && t.id === r.id)) same.targets.push(r);
			recs = recs.filter((r) => !lacking.includes(r));
		}
		// On none (an empty list): nothing to do.
		if (d.target && !recs.length) return;
		let unsure = d.target?.delicate ? (pc | (targets?.o ?? 0)) & UNSURE : 0;
		for (const [k, a] of Object.entries(args)) {
			const decl = d.args[k];
			const o = a.o | pc;
			if (decl?.leaves && o & (FAMILY | FROM.ai))
				throw new RunError(
					'refused',
					`\`${name}\`’s \`${k}\` leaves Seilide: it cannot carry the family’s data`
				);
			if (decl?.delicate) unsure |= o & UNSURE;
		}
		const supervised =
			inSupervised || !d.autonomous || recs.length > MAX_ALONE || loop > MAX_ALONE || unsure !== 0;
		effects.push({
			effect: name,
			targets: recs,
			args: Object.fromEntries(Object.entries(args).map(([k, a]) => [k, a.v])),
			supervised,
			...(unsure && !inSupervised ? { decidedBy: said(unsure) } : {})
		});
	};

	const run = async (
		list: NowStmt[],
		outer: Env,
		inSupervised: boolean,
		loop: number,
		pc: number
	): Promise<void> => {
		// Names given in this block: after the ones around it, gone when it ends.
		let env = outer;
		const at = () => ({ env });
		for (const s of list) {
			switch (s.k) {
				case 'let':
					env = withName(env, s.name, await value(s.value, at()));
					break;
				case 'if': {
					const c = await value(s.cond, at());
					const yes = bool(c.v, 'what the `if` looks at');
					await run(yes ? s.then : s.else, env, inSupervised, loop, pc | c.o);
					break;
				}
				case 'each': {
					const items = await value(s.of, at());
					// A hash's (#744): each pair, its key and its value.
					const all = items.v instanceof Map ? [...items.v] : (items.v as Val[]);
					// One after another: what is done keeps its order.
					for (const item of all)
						await run(
							s.body,
							named(env, s.param, s.param2, T0(item, items.o)),
							inSupervised,
							Math.max(loop, all.length),
							pc | items.o
						);
					break;
				}
				case 'effect': {
					const d = m.effects[s.name]!;
					const pos = [...s.args];
					const targets = d.target ? await value(pos.shift()!, at()) : null;
					const args: Record<string, T> = {};
					if (d.positional && pos[0]) args[d.positional] = await value(pos[0], at());
					for (const [k, v] of Object.entries(s.kw)) args[k] = await value(v, at());
					plan(s.name, targets, args, inSupervised, loop, pc);
					break;
				}
				case 'set': {
					const of = await value(s.target.of, at());
					if (!of.v) unknown(`what has \`${s.target.name}\``);
					const rec = of.v as Rec;
					const name = m.records[rec.record]!.fields[s.target.name]!.writable!;
					plan(name, of, { value: await value(s.value, at()) }, inSupervised, loop, pc);
					break;
				}
				case 'supervised':
					await run(s.body, env, true, loop, pc);
					break;
				case 'puts': {
					const got = await value(s.value, at());
					// As Ruby: nil is an empty line; here, none.
					if (got.v !== null) lines.push(T0(written(got.v, s.value.ty), got.o | pc));
					break;
				}
				case 'return': {
					// Within a last `if`'s branch: which one, chosen by its condition, comes along.
					const got = await value(s.value, at());
					// A hash or a pair (#744): the answer is it written, «Ana: 3, Luis: 1».
					const v =
						got.v !== null &&
						(got.v instanceof Map || s.value.ty === 'pair' || s.value.ty === 'pairs')
							? written(got.v, s.value.ty)
							: got.v;
					returned = T0(v, got.o | pc);
					break;
				}
				case 'expr':
					break;
			}
		}
	};
	await run(order.body, null, false, 0, 0);
	// Set inside `run`, which TypeScript does not follow.
	// What `puts` said, and the answer after it if there is one: all of it the answer.
	const last = returned as T | null;
	if (lines.length) {
		const all = last && last.v !== null ? [...lines, T0(asText(last.v), last.o)] : lines;
		return {
			effects: merged(effects),
			left,
			value: T0(
				all.map((x) => String(x.v)).join('\n'),
				all.reduce((o, x) => o | x.o, 0)
			)
		};
	}
	return { effects: merged(effects), left, value: last };
}

/** At most `n` at once; the rest wait their turn, each going in as another comes out. */
export function limiter(n: number) {
	let running = 0;
	const waiting: (() => void)[] = [];
	return async <R>(f: () => Promise<R>): Promise<R> => {
		if (running < n) running++;
		else await new Promise<void>((go) => waiting.push(go));
		try {
			return await f();
		} finally {
			// Its place, to the next one waiting; none, one fewer running.
			const next = waiting.shift();
			if (next) next();
			else running--;
		}
	};
}

/** The `ask` in a block's value, if any: the one asked for each item. */
function findAsk(e: Expr): (Expr & { k: 'call' }) | null {
	if (e.k === 'call' && e.name === 'ask') return e;
	const kids: Expr[] =
		e.k === 'seq'
			? [...e.lets.map((l) => l.value), e.value]
			: e.k === 'ifx'
				? [e.cond, e.then, ...(e.else ? [e.else] : [])]
				: e.k === 'bin'
					? [e.a, e.b]
					: e.k === 'not'
						? [e.a]
						: e.k === 'field'
							? [e.of]
							: e.k === 'method'
								? [e.of, ...e.args]
								: e.k === 'index'
									? [e.of, e.key]
									: e.k === 'str'
										? e.parts.filter((p): p is Expr => typeof p !== 'string')
										: e.k === 'call'
											? [...e.args, ...Object.values(e.kw)]
											: e.k === 'list'
												? e.items
												: [];
	for (const k of kids) {
		const f = findAsk(k);
		if (f) return f;
	}
	return null;
}

/** The same effect with the same values, one after another (a loop's): one, on all its records. */
function merged(list: PlannedEffect[]) {
	const out: PlannedEffect[] = [];
	for (const e of list) {
		const last = out.at(-1);
		if (
			last &&
			last.targets.length &&
			e.targets.length &&
			last.effect === e.effect &&
			last.supervised === e.supervised &&
			JSON.stringify(last.decidedBy) === JSON.stringify(e.decidedBy) &&
			JSON.stringify(last.args) === JSON.stringify(e.args)
		)
			last.targets.push(...e.targets);
		else out.push({ ...e, targets: [...e.targets] });
	}
	// Merged, more than `MAX_ALONE` at once is offered, even if each alone was not.
	for (const e of out) if (e.targets.length > MAX_ALONE) e.supervised = true;
	return out;
}

/** Two values in order: numbers; days and times as written (ISO); texts as Spanish sorts them. */
function compare(x: Val, y: Val): number {
	if (typeof x === 'number' && typeof y === 'number') return x - y;
	const a = String(x);
	const b = String(y);
	return /^\d{4}-\d{2}-\d{2}|^\d{2}:\d{2}/.test(a)
		? a < b
			? -1
			: a > b
				? 1
				: 0
		: a.localeCompare(b, 'es');
}

/**
 * A value as a text: a hash or a list of pairs (#744), «Ana: 3, Luis: 1» (with lists as values,
 * «; » between them); a pair, «Ana: 3»; a list, its items with «, »; a duration, «1 h 30 min»; a
 * record, its id.
 */
function written(v: Val, ty?: Kind): string {
	const one = (x: Val): string =>
		x === null ? '' : Array.isArray(x) ? x.map(one).join(', ') : isRec(x) ? x.id : asText(x);
	const pairs = (list: Val[][]) =>
		list
			.map(([k, x]) => `${one(k ?? null)}: ${one(x ?? null)}`)
			.join(list.some(([, x]) => Array.isArray(x)) ? '; ' : ', ');
	if (v instanceof Map) return pairs([...v]);
	if (ty === 'pairs' && Array.isArray(v)) return pairs(v.filter(Array.isArray));
	if (ty === 'pair' && Array.isArray(v)) return pairs([v]);
	if (ty === 'duration' || ty === 'days') return durationText(Number(v));
	return one(v);
}

/** A value put in a text: a number as Spanish writes it (`60,47`), the rest as it is. */
function asText(v: Val): string {
	return typeof v === 'number' ? String(v).replace('.', ',') : String(v);
}

/** A day (YYYY-MM-DD) and so many days after (or before, negative). */
function addDays(day: string, n: number): string {
	const d = new Date(`${day}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + Math.round(n));
	return d.toISOString().slice(0, 10);
}

/** Days from `from` to `to` (YYYY-MM-DD): negative if `to` is before. */
function daysBetween(from: string, to: string): number {
	return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

// ——— Moments and durations (#742) ———

const pad = (n: number) => String(n).padStart(2, '0');
/** A Date as the family's moment, «YYYY-MM-DD HH:MM» (the process's time zone is the family's). */
export function momentOf(d: Date): string {
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** A moment as a Date: its wall clock, in the process's time zone. */
const dateOf = (m: string) => new Date(`${m.slice(0, 10)}T${m.slice(11, 16)}:00`);
/** So many minutes after (or before) a moment, as time passes: across midnight and the clock change. */
function momentPlus(m: string, minutes: number): string {
	return momentOf(new Date(dateOf(m).getTime() + Math.round(minutes) * 60_000));
}

/** «1 h 30 min», «2 días», «45 min», «0 min». */
export function durationText(minutes: number): string {
	const sign = minutes < 0 ? '-' : '';
	let left = Math.round(Math.abs(minutes));
	const days = Math.floor(left / 1440);
	left -= days * 1440;
	const h = Math.floor(left / 60);
	const min = left - h * 60;
	const parts = [
		...(days ? [`${days} ${days === 1 ? 'día' : 'días'}`] : []),
		...(h ? [`${h} h`] : []),
		...(min || (!days && !h) ? [`${min} min`] : [])
	];
	return sign + parts.join(' ');
}

/** «hoy a las 04:00», «mañana a las 04:00», «el jueves 10 a las 04:00». */
function whenOf(m: string, today: string): string {
	const day = m.slice(0, 10);
	const at = `a las ${m.slice(11, 16)}`;
	if (day === today) return `hoy ${at}`;
	if (day === addDays(today, 1)) return `mañana ${at}`;
	if (day === addDays(today, -1)) return `ayer ${at}`;
	return `el ${dayName(day)} ${at}`;
}

/** Monday (as here) of a day's week. */
function weekStart(day: string): string {
	const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
	return addDays(day, -((wd + 6) % 7));
}

/** A value's own (`7.days`, `today.end_of_month`, `x.at.when`); undefined, none of those. */
function ownOf(name: string, kind: Kind | undefined, v: Val, now: string): Val | undefined {
	if (v === null) return undefined;
	const today = now.slice(0, 10);
	const d = DURATIONS[name];
	if (typeof v === 'number' && d && kind === undefined) return v * d.minutes;
	if ((kind === 'duration' || kind === 'days') && typeof v === 'number') {
		if (name === 'from_now') return momentPlus(now, v);
		if (name === 'ago') return momentPlus(now, -v);
	}
	if ((kind === 'day' || kind === 'moment') && typeof v === 'string') {
		const day = v.slice(0, 10);
		// A day is past once it is over, future before it starts; a moment, against now.
		if (name === 'past?') return kind === 'day' ? day < today : v < now;
		if (name === 'future?') return kind === 'day' ? day > today : v > now;
		if (name === 'today?') return day === today;
		const wd = (WEEKDAY_ASKS as readonly string[]).indexOf(name);
		if (wd >= 0) return new Date(`${day}T12:00:00Z`).getUTCDay() === wd;
		if (name === 'beginning_of_day') return `${day} 00:00`;
		if (name === 'end_of_day') return `${day} 23:59`;
	}
	if (kind === 'day' && typeof v === 'string') {
		const month = v.slice(0, 8);
		switch (name) {
			case 'beginning_of_week':
				return weekStart(v);
			case 'end_of_week':
				return addDays(weekStart(v), 6);
			case 'beginning_of_month':
				return `${month}01`;
			case 'end_of_month':
				return addDays(`${addDays(`${month}28`, 4).slice(0, 8)}01`, -1);
			case 'tomorrow':
				return addDays(v, 1);
			case 'yesterday':
				return addDays(v, -1);
		}
	}
	if (kind === 'moment' && typeof v === 'string') {
		if (name === 'day') return v.slice(0, 10);
		if (name === 'time') return v.slice(11, 16);
		if (name === 'when') return whenOf(v, today);
	}
	// A number's own (#743).
	if (kind === undefined && typeof v === 'number') {
		if (name === 'abs') return Math.abs(v);
		if (name === 'floor') return Math.floor(v);
		if (name === 'ceil') return Math.ceil(v);
		if (name === 'even?') return Number.isInteger(v) && v % 2 === 0;
		if (name === 'odd?') return Number.isInteger(v) && Math.abs(v % 2) === 1;
		if (name === 'zero?') return v === 0;
		if (name === 'positive?') return v > 0;
		if (name === 'negative?') return v < 0;
	}
	// A text's own (#743).
	if (kind === undefined && typeof v === 'string') {
		// As Ruby: the number it starts with, else 0 («12,5 €» is 12.5, as written here).
		if (name === 'to_i' || name === 'to_f') {
			const n = Number.parseFloat(v.trim().replace(',', '.'));
			return Number.isFinite(n) ? (name === 'to_i' ? Math.trunc(n) : n) : 0;
		}
		if (name === 'upcase') return v.toLocaleUpperCase('es');
		if (name === 'downcase') return v.toLocaleLowerCase('es');
		if (name === 'capitalize')
			return v.charAt(0).toLocaleUpperCase('es') + v.slice(1).toLocaleLowerCase('es');
		if (name === 'strip') return v.trim();
		if (name === 'size' || name === 'length') return [...v].length;
	}
	if ((kind === 'duration' || kind === 'days') && typeof v === 'number') {
		if (name === 'in_minutes') return v;
		if (name === 'in_hours') return Math.round((v / 60) * 100) / 100;
	}
	return undefined;
}

const t0 = (v: Val, o: number): T => ({ v, o });

/** `+ - * /` with moments, days and durations, as the check let them (#742); nil gives nil. */
function timed(
	op: BinOp,
	a: T,
	b: T,
	ka: Kind | undefined,
	kb: Kind | undefined,
	k: Kind | undefined
): T {
	const o = a.o | b.o;
	if (a.v === null || b.v === null) return t0(null, o);
	const dur = (x: Kind | undefined) => x === 'duration' || x === 'days';
	const sign = op === '-' ? -1 : 1;
	if (ka === 'moment' && kb === 'moment')
		return t0((dateOf(String(a.v)).getTime() - dateOf(String(b.v)).getTime()) / 60_000, o);
	if (ka === 'moment' && dur(kb)) return t0(momentPlus(String(a.v), sign * Number(b.v)), o);
	if (dur(ka) && kb === 'moment') return t0(momentPlus(String(b.v), Number(a.v)), o);
	if (ka === 'day' && dur(kb))
		return k === 'day'
			? t0(addDays(String(a.v), (sign * Number(b.v)) / 1440), o)
			: t0(momentPlus(`${String(a.v)} 00:00`, sign * Number(b.v)), o);
	const x = Number(a.v);
	const y = Number(b.v);
	if (op === '/' && y === 0) return t0(null, o);
	return t0(op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : x / y, o);
}
