import { MAX_ALONE, type Manifest } from './manifest.ts';
import type { Expr, NowStmt, Order } from './now.ts';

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
}

export interface PlannedEffect {
	effect: string;
	/** The records it acts on (none: an effect without one, as a notice). */
	targets: Rec[];
	args: Record<string, unknown>;
	supervised: boolean;
}

/** Why an order stopped: something not known (nil where a value was needed), or the AI. */
export class RunError extends Error {
	constructor(
		readonly kind: 'unknown' | 'ai_failed',
		why: string
	) {
		super(why);
	}
}

type Val = string | number | boolean | null | Rec | Val[];
const isRec = (v: unknown): v is Rec =>
	!!v && typeof v === 'object' && !Array.isArray(v) && 'record' in v && 'id' in v;

/** A placeholder while a loop's questions are gathered: never a value of its own. */
const ASKING = Symbol('asking');

interface Ctx {
	/** In a block's first pass, its question; in the second, its answer. */
	ask?: (q: string, about: Rec | null) => Val | typeof ASKING;
}

export async function runOrder(order: Order, m: Manifest, host: Host) {
	const effects: PlannedEffect[] = [];
	const scopes: Map<string, Val>[] = [new Map()];
	const lookup = (name: string) => {
		for (let i = scopes.length - 1; i >= 0; i--)
			if (scopes[i]!.has(name)) return scopes[i]!.get(name)!;
		throw new RunError('unknown', `\`${name}\` has no value`);
	};
	const unknown: (what: string) => never = (what) => {
		throw new RunError('unknown', `${what} is not known`);
	};
	const bool = (v: Val, what: string) => {
		if (v === null) unknown(what);
		return v === true;
	};

	const asks = async (e: Expr & { k: 'call' }, list: { question: string; about: Rec | null }[]) => {
		const as = (e.kw.as as { v: AskAs }).v;
		const choices = e.kw.choices ? ((await value(e.kw.choices, {})) as string[]) : [];
		try {
			return await host.askMany(list, as, choices);
		} catch (error) {
			throw new RunError(
				'ai_failed',
				`the AI did not answer (${error instanceof Error ? error.message : error})`
			);
		}
	};

	const value = async (e: Expr, ctx: Ctx): Promise<Val> => {
		switch (e.k) {
			case 'lit':
				return e.v;
			case 'str': {
				let s = '';
				for (const p of e.parts) {
					if (typeof p === 'string') s += p;
					else {
						const v = await value(p, ctx);
						// As Ruby: nil is put in as nothing.
						s += v === null ? '' : Array.isArray(v) ? v.join(', ') : isRec(v) ? v.id : String(v);
					}
				}
				return s;
			}
			case 'list':
				return inTurn(e.items, (x) => value(x, ctx));
			case 'var':
				return lookup(e.name);
			case 'field':
			case 'method': {
				const of = await value(e.of, ctx);
				if (of === null) unknown(`what has \`${e.name}\``);
				if (Array.isArray(of)) return listMethod(e, of, ctx);
				if (isRec(of)) return (of.fields[e.name] ?? null) as Val;
				if (typeof of === 'string' && e.name === 'include?' && e.k === 'method') {
					const v = await value(e.args[0]!, ctx);
					return v === null ? null : of.toLowerCase().includes(String(v).toLowerCase());
				}
				throw new RunError('unknown', `no \`${e.name}\``);
			}
			case 'call': {
				if (e.name === 'ask') {
					const q = String(await value(e.args[0]!, ctx));
					const about = e.kw.about ? ((await value(e.kw.about, ctx)) as Rec | null) : null;
					if (ctx.ask) return ctx.ask(q, about) as Val;
					const [got] = await asks(e, [{ question: q, about }]);
					return got ?? null;
				}
				const args: Record<string, unknown> = {};
				for (const [k, v] of Object.entries(e.kw)) args[k] = await value(v, ctx);
				const got = await host.read(e.name, args);
				return got.slice(0, m.collections[e.name]!.max);
			}
			case 'bin': {
				if (e.op === 'and') {
					const a = await value(e.a, ctx);
					if (a === false) return false;
					const b = await value(e.b, ctx);
					return a === null || b === null ? (b === false ? false : null) : a === true && b === true;
				}
				if (e.op === 'or') {
					const a = await value(e.a, ctx);
					if (a === true) return true;
					const b = await value(e.b, ctx);
					return a === null || b === null ? (b === true ? true : null) : b === true;
				}
				const a = await value(e.a, ctx);
				const b = await value(e.b, ctx);
				if ((a as unknown) === ASKING || (b as unknown) === ASKING) return ASKING as unknown as Val;
				// nil compared with nil: whether it is none; with a value, not known.
				if (a === null || b === null) {
					if (e.op === '==' || e.op === '!=') {
						if (e.a.k === 'lit' || e.b.k === 'lit') return (a === b) === (e.op === '==');
					}
					return null;
				}
				const x = isRec(a) ? a.id : a;
				const y = isRec(b) ? b.id : b;
				switch (e.op) {
					case '==':
						return x === y;
					case '!=':
						return x !== y;
					case '<':
						return x < y;
					case '>':
						return x > y;
					case '<=':
						return x <= y;
					case '>=':
						return x >= y;
				}
				break;
			}
			case 'not': {
				const a = await value(e.a, ctx);
				if ((a as unknown) === ASKING) return ASKING as unknown as Val;
				return a === null ? null : !a;
			}
		}
		return null;
	};

	/** A block's value for each item; its question to the AI, if any, asked once for all of them. */
	const eachValue = async (e: Expr & { k: 'method' }, items: Val[], ctx: Ctx) => {
		const block = e.block!;
		const body = (block.body[0] as NowStmt & { k: 'expr' }).e;
		const on = async (item: Val, c: Ctx) => {
			scopes.push(new Map([[block.param, item]]));
			try {
				return await value(body, c);
			} finally {
				scopes.pop();
			}
		};
		const askIn = findAsk(body);
		// One after another: each item's variable is in the scopes while it is evaluated.
		if (!askIn) return inTurn(items, (x) => on(x, ctx));
		// First, the questions; then the answers, each its own.
		const asked: ({ question: string; about: Rec | null } | null)[] = [];
		for (const item of items) {
			let q: { question: string; about: Rec | null } | null = null;
			await on(item, {
				ask: (question, about) => {
					q = { question, about };
					return ASKING;
				}
			}).catch(() => null);
			asked.push(q);
		}
		const list = asked.filter((x) => x !== null);
		const answers = list.length ? await asks(askIn, list) : [];
		let n = 0;
		const out: Val[] = [];
		for (const [i, item] of items.entries()) {
			const answer = asked[i] ? (answers[n++] ?? null) : null;
			out.push(await on(item, { ask: () => answer }));
		}
		return out;
	};

	const listMethod = async (
		e: Expr & { k: 'field' | 'method' },
		of: Val[],
		ctx: Ctx
	): Promise<Val> => {
		switch (e.name) {
			case 'count':
				return of.length;
			case 'first':
				return of[0] ?? null;
			case 'empty?':
				return of.length === 0;
			case 'any?':
				if (e.k === 'method' && e.block)
					return (await eachValue(e, of, ctx)).some((v) => v === true);
				return of.length > 0;
			case 'join': {
				const sep = e.k === 'method' && e.args[0] ? String(await value(e.args[0], ctx)) : ', ';
				return of.filter((x) => x !== null).join(sep);
			}
			case 'map':
			case 'collect':
				return eachValue(e as Expr & { k: 'method' }, of, ctx);
			case 'select': {
				const keep = await eachValue(e as Expr & { k: 'method' }, of, ctx);
				// Not known for one: left out, and said so where the plan is offered.
				return of.filter((_, i) => keep[i] === true);
			}
		}
		throw new RunError('unknown', `a list has no \`${e.name}\``);
	};

	const supervisedOf = (name: string, targets: Rec[], inSupervised: boolean, loop: number) =>
		inSupervised || !m.effects[name]!.autonomous || targets.length > MAX_ALONE || loop > MAX_ALONE;

	const run = async (list: NowStmt[], inSupervised: boolean, loop: number): Promise<void> => {
		for (const s of list) {
			switch (s.k) {
				case 'let':
					scopes.at(-1)!.set(s.name, await value(s.value, {}));
					break;
				case 'if': {
					const c = bool(await value(s.cond, {}), 'what the `if` looks at');
					scopes.push(new Map());
					try {
						await run(c ? s.then : s.else, inSupervised, loop);
					} finally {
						scopes.pop();
					}
					break;
				}
				case 'each': {
					const items = (await value(s.of, {})) as Val[];
					for (const item of items) {
						scopes.push(new Map([[s.param, item]]));
						try {
							await run(s.body, inSupervised, Math.max(loop, items.length));
						} finally {
							scopes.pop();
						}
					}
					break;
				}
				case 'effect': {
					const d = m.effects[s.name]!;
					const pos = [...s.args];
					let targets: Rec[] = [];
					if (d.target) {
						const t = await value(pos.shift()!, {});
						targets = (Array.isArray(t) ? t : [t]).filter(isRec);
					}
					const args: Record<string, unknown> = {};
					if (d.positional && pos[0]) args[d.positional] = await value(pos[0], {});
					for (const [k, v] of Object.entries(s.kw)) args[k] = await value(v, {});
					// On none (an empty list): nothing to do.
					if (d.target && !targets.length) break;
					effects.push({
						effect: s.name,
						targets,
						args,
						supervised: supervisedOf(s.name, targets, inSupervised, loop)
					});
					break;
				}
				case 'set': {
					const of = (await value(s.target.of, {})) as Rec | null;
					if (!of) unknown(`what has \`${s.target.name}\``);
					const name = m.records[of.record]!.fields[s.target.name]!.writable!;
					effects.push({
						effect: name,
						targets: [of],
						args: { value: await value(s.value, {}) },
						supervised: supervisedOf(name, [of], inSupervised, loop)
					});
					break;
				}
				case 'supervised':
					await run(s.body, true, loop);
					break;
				case 'expr':
					break;
			}
		}
	};
	await run(order.body, false, 0);
	return { effects: merged(effects) };
}

/** Each in turn, never at once: a block's variable is pushed in the scopes while it runs. */
async function inTurn<T, R>(list: T[], f: (x: T) => Promise<R>) {
	const out: R[] = [];
	for (const x of list) out.push(await f(x));
	return out;
}

/** The `ask` in a block's value, if any: the one asked for each item. */
function findAsk(e: Expr): (Expr & { k: 'call' }) | null {
	if (e.k === 'call' && e.name === 'ask') return e;
	const kids: Expr[] =
		e.k === 'bin'
			? [e.a, e.b]
			: e.k === 'not'
				? [e.a]
				: e.k === 'field'
					? [e.of]
					: e.k === 'method'
						? [e.of, ...e.args]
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
			JSON.stringify(last.args) === JSON.stringify(e.args)
		)
			last.targets.push(...e.targets);
		else out.push({ ...e, targets: [...e.targets] });
	}
	// Merged, more than `MAX_ALONE` at once is offered, even if each alone was not.
	for (const e of out) if (e.targets.length > MAX_ALONE) e.supervised = true;
	return out;
}
