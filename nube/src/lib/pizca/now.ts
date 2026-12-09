import { PizcaError, type Pos } from './error.ts';
import {
	readExprSyntax,
	readOrderSyntax,
	type SArg,
	type SExpr,
	type SIf,
	type SStmt
} from './syntax.ts';
import { typeSaid, type FieldType, type Manifest } from './manifest.ts';

/**
 * Pizca's orders (#711, phase 5): `now do … end`, done once (by voice, a chat), with variables,
 * the host's collections and loops over them. Read here into their statements and checked against
 * the host's manifest: names given once, seen in their block, fields and methods that exist, the
 * effects it has. Anything else, a `PizcaError` saying where, for the AI to write it again.
 */

export type { Pos };

/** What the check found a value to be, for the run (#742): how to add it up, how to write it. */
export type Kind = 'day' | 'moment' | 'duration' | 'days' | 'pair' | 'pairs';

export type Expr = (
	| { k: 'lit'; v: string | number | boolean | null; sym?: boolean; at: Pos }
	| { k: 'str'; parts: (string | Expr)[]; at: Pos }
	| { k: 'list'; items: Expr[]; at: Pos }
	| { k: 'var'; name: string; at: Pos }
	/** `safe`: after `&.` (#743), nil gives nil. */
	| { k: 'field'; of: Expr; name: string; safe?: true; at: Pos }
	| { k: 'method'; of: Expr; name: string; args: Expr[]; block?: Block; safe?: true; at: Pos }
	| { k: 'call'; name: string; args: Expr[]; kw: Record<string, Expr>; at: Pos }
	/** `x[k]` (#744): a hash's value by its key, a list's (or a pair's) item by its place. */
	| { k: 'index'; of: Expr; key: Expr; at: Pos }
	/** `value`: an `or` of values, not of yes or no (#743): `c.time || "todo el día"`. */
	| { k: 'bin'; op: BinOp; a: Expr; b: Expr; value?: true; at: Pos }
	| { k: 'not'; a: Expr; at: Pos }
	/** `if c then a elsif d then b else e end` as a value, as Ruby: without `else`, nil. */
	| { k: 'ifx'; cond: Expr; then: Expr; else: Expr | null; at: Pos }
	/** A branch of an `if` that gives a value: names given first, then its value (its last line). */
	| { k: 'seq'; lets: { name: string; value: Expr; at: Pos }[]; value: Expr; at: Pos }
) & { ty?: Kind };

export type { BinOp } from './syntax.ts';
import type { BinOp } from './syntax.ts';

/** `{ |c| … }` or `do |c| … end`; without `|c|`, Ruby's `it`. */
export interface Block {
	param: string;
	/** `|k, v|` (#744): the second part of each pair. */
	param2?: string;
	body: NowStmt[];
}

export type NowStmt =
	| { k: 'let'; name: string; value: Expr; at: Pos }
	| { k: 'if'; cond: Expr; then: NowStmt[]; else: NowStmt[]; at: Pos }
	| { k: 'each'; of: Expr; param: string; param2?: string; body: NowStmt[]; at: Pos }
	/** An effect: `notify("…")`, `remind(citas, before: :hour)`. */
	| { k: 'effect'; name: string; args: Expr[]; kw: Record<string, Expr>; at: Pos }
	/** `x.field = value`: the effect the manifest says writes it. */
	| { k: 'set'; target: Expr & { k: 'field' }; value: Expr; at: Pos }
	| { k: 'supervised'; body: NowStmt[]; at: Pos }
	/**
	 * `return "…"`: what the order comes to, for whoever runs it to give its meaning (an answer
	 * written or said, a notice): once, at its end. Not an effect: it does nothing by itself.
	 */
	| { k: 'return'; value: Expr; at: Pos }
	/** `puts "…"` (#743): a line more of the answer, as a Ruby script's output; it tells no one else. */
	| { k: 'puts'; value: Expr; at: Pos }
	/** A block's value (`select { |c| … }`): its one expression. */
	| { k: 'expr'; e: Expr; at: Pos };

export interface Order {
	understood?: string;
	whyNot?: string;
	body: NowStmt[];
}

/** List methods, and what each takes. */
const LIST_METHODS = new Set([
	'count',
	'first',
	'last',
	'empty?',
	'any?',
	'join',
	'map',
	'collect',
	'select',
	'reject',
	'find',
	'all?',
	'none?',
	'include?',
	'each',
	'sum',
	'min',
	'max',
	'min_by',
	'max_by',
	'sort',
	'sort_by',
	'reverse',
	'size',
	'length',
	'uniq',
	'compact',
	'flat_map',
	'take',
	'drop',
	'sample',
	'tally',
	'group_by',
	'to_h'
]);
/** A hash's own (#744); besides, what a list does, on its pairs. */
const HASH_METHODS = [
	'keys',
	'values',
	'transform_values',
	'key?',
	'has_key?',
	'include?',
	'to_a',
	'to_h',
	'size',
	'length',
	'count',
	'empty?',
	'any?',
	'map',
	'collect',
	'flat_map',
	'select',
	'reject',
	'find',
	'all?',
	'none?',
	'sum',
	'min_by',
	'max_by',
	'sort_by',
	'first',
	'take',
	'drop',
	'each'
];
const BLOCK_VALUE = new Set([
	'map',
	'collect',
	'select',
	'reject',
	'find',
	'count',
	'any?',
	'all?',
	'none?',
	'sum',
	'min_by',
	'max_by',
	'sort_by',
	'group_by',
	'transform_values'
]);
/** What can be put in order (`<`, `sort`, `min`): numbers, days, times, texts. */
const ORDERED = ['number', 'day', 'time', 'text', 'moment', 'duration'];
/** Rails' durations (#742): `7.days`, `1.hour`, `30.minutes`, in minutes; days only, a day's. */
export const DURATIONS: Record<string, { minutes: number; days: boolean }> = {
	day: { minutes: 1440, days: true },
	days: { minutes: 1440, days: true },
	week: { minutes: 7 * 1440, days: true },
	weeks: { minutes: 7 * 1440, days: true },
	hour: { minutes: 60, days: false },
	hours: { minutes: 60, days: false },
	minute: { minutes: 1, days: false },
	minutes: { minutes: 1, days: false }
};
/** A day's own (#742, as ActiveSupport): another day. */
export const DAY_METHODS = [
	'beginning_of_week',
	'end_of_week',
	'beginning_of_month',
	'end_of_month',
	'tomorrow',
	'yesterday'
] as const;
/** `today.saturday?` (#742): Sunday first, as Ruby's `wday`. */
export const WEEKDAY_ASKS = [
	'sunday?',
	'monday?',
	'tuesday?',
	'wednesday?',
	'thursday?',
	'friday?',
	'saturday?'
] as const;
/** A number's own (#743): another number, or yes or no. */
const NUMBER_METHODS = ['abs', 'floor', 'ceil'];
const NUMBER_ASKS = ['even?', 'odd?', 'zero?', 'positive?', 'negative?'];
/** A text's own (#743), another text. */
const TEXT_METHODS = ['upcase', 'downcase', 'capitalize', 'strip'];
/** Asked of a day or a moment against now (#742): `c.at.past?`, `c.day.today?`. */
const NOW_ASKS = ['past?', 'future?', 'today?'];
const WORDS = new Set([
	'now',
	'if',
	'elsif',
	'else',
	'end',
	'do',
	'then',
	'not',
	'and',
	'or',
	'ask',
	'supervised',
	'return',
	'true',
	'false',
	'nil',
	'it',
	'today',
	'for',
	'in',
	'begin',
	'rescue',
	'retry'
]);

/**
 * An order's syntax tree as its statements: what only an order has (variables, fields, blocks)
 * read into `NowStmt` and `Expr`, with where each is. What a rule has and an order does not
 * (`on`, `begin`, `said:`) is said where it is written.
 */
class OrderRead {
	constructor(private pos: (at: number) => Pos) {}

	private fail(why: string, at: number): never {
		const p = this.pos(at);
		throw new PizcaError(p.line, p.col, why);
	}

	order(keys: { label: string; text: string; at: number }[], body: SStmt[]): Order {
		const out: Order = { body: [] };
		for (const k of keys) {
			if (k.label === 'understood') out.understood = k.text;
			else if (k.label === 'why_not') out.whyNot = k.text;
			else this.fail(`\`now\` does not take \`${k.label}\``, k.at);
		}
		out.body = this.stmts(body);
		// As Ruby: its last line, if a value, is what it comes to; a last `if`, each branch's last.
		tail(out.body);
		return out;
	}

	private stmts(list: SStmt[]): NowStmt[] {
		return guarded(list).map((s) => this.stmt(s));
	}

	private name(v: string, what: string, at: number) {
		if (WORDS.has(v) || v.endsWith('?')) this.fail(`\`${v}\` cannot name ${what}`, at);
		return v;
	}

	private noSaid(s: SIf) {
		const said = s.said ?? s.elseSaid;
		if (said) this.fail('`said:` goes in a rule, not in an order', said.at);
	}

	private stmt(s: SStmt): NowStmt {
		const at = this.pos(s.at);
		switch (s.k) {
			case 'if':
				this.noSaid(s);
				return {
					k: 'if',
					cond: this.expr(s.cond),
					then: this.stmts(s.then),
					else: this.stmts(s.else),
					at
				};
			case 'return':
				return { k: 'return', value: this.expr(s.value), at };
			case 'supervised': {
				const body = this.stmts(s.body);
				if (!body.length) this.fail('`supervised` needs something to do inside', s.at);
				return { k: 'supervised', body, at };
			}
			// `for c in citas do … end`, as Ruby has it: read as `citas.each do |c| … end`.
			case 'for':
				return {
					k: 'each',
					of: this.expr(s.of),
					param: this.name(s.param, 'the loop variable', s.paramAt),
					body: this.stmts(s.body),
					at
				};
			case 'on':
			case 'begin':
			case 'retry':
				this.fail(`\`${s.k}\` is not available in an order`, s.at);
			// eslint-disable-next-line no-fallthrough
			case 'assign': {
				if (s.target.k === 'var')
					return {
						k: 'let',
						name: this.name(s.target.name, 'a variable', s.target.at),
						value: this.expr(s.value),
						at
					};
				if (s.target.k !== 'field')
					this.fail('only a variable or a field (`x.reminder = …`) can be given a value', s.at);
				const target = this.expr(s.target) as Expr & { k: 'field' };
				return { k: 'set', target, value: this.expr(s.value), at };
			}
			case 'expr': {
				const e = s.e;
				// A name alone (`x`, `music_home`): a value.
				if (e.k === 'call' && e.bare && !e.args.length)
					return { k: 'expr', e: this.expr({ k: 'var', name: e.name, at: e.at }), at };
				if (e.k === 'call' && e.name === 'puts') {
					const a = this.args(e.args);
					if (a.args.length !== 1 || Object.keys(a.kw).length)
						this.fail('`puts` takes one value: `puts "…"`', e.at);
					return { k: 'puts', value: a.args[0]!, at };
				}
				if (e.k === 'call') return { k: 'effect', name: e.name, ...this.args(e.args), at };
				if (e.k === 'method' && e.name === 'each') {
					if (!e.block)
						this.fail('`each` needs its block: `each do |x| … end` or `each { … }`', s.at);
					const block = this.block('each', e.block);
					return {
						k: 'each',
						of: this.expr(e.of),
						param: block.param,
						...(block.param2 ? { param2: block.param2 } : {}),
						body: block.body,
						at
					};
				}
				// A value alone: only as the order's last line, its answer (the check says so elsewhere).
				return { k: 'expr', e: this.expr(e), at };
			}
		}
	}

	private args(list: SArg[]) {
		const args: Expr[] = [];
		const kw: Record<string, Expr> = {};
		for (const a of list) {
			if (a.pass)
				this.fail(
					`\`&:${String((a.value as { v: unknown }).v)}\` goes alone, after a list’s method: \`map(&:title)\``,
					a.at
				);
			if (a.key !== null) {
				if (a.key in kw) this.fail(`\`${a.key}\` given twice`, a.at);
				kw[a.key] = this.expr(a.value);
			} else {
				if (Object.keys(kw).length)
					this.fail('a value without its name goes before the named ones', a.at);
				args.push(this.expr(a.value));
			}
		}
		return { args, kw };
	}

	private block(method: string, b: NonNullable<Extract<SExpr, { k: 'method' }>['block']>): Block {
		const param = b.param === null ? 'it' : this.name(b.param, 'the block variable', b.at);
		const two =
			b.param2 === null ? {} : { param2: this.name(b.param2, 'the block variable', b.at) };
		if (!BLOCK_VALUE.has(method)) return { param, ...two, body: this.stmts(b.body) };
		// A block that gives a value (`select { |c| … }`): its one expression.
		const [only, ...more] = b.body;
		if (!only || more.length || only.k !== 'expr')
			this.fail(`\`${method}\`’s block is one value: \`${method} { |x| … }\``, b.at);
		const e =
			only.e.k === 'call' && only.e.bare && !only.e.args.length
				? ({ k: 'var', name: only.e.name, at: only.e.at } as const)
				: only.e;
		return { param, ...two, body: [{ k: 'expr', e: this.expr(e), at: this.pos(only.at) }] };
	}

	private expr(e: SExpr): Expr {
		const at = this.pos(e.at);
		switch (e.k) {
			case 'lit':
				if (typeof e.v === 'string' && e.dq && e.v.includes('#{'))
					return this.interpolated(e.v, at);
				return { k: 'lit', v: e.v, ...(e.sym ? { sym: true } : {}), at };
			case 'list':
				return { k: 'list', items: e.items.map((x) => this.expr(x)), at };
			case 'hash':
				this.fail('expected a value, found `{`', e.at);
			// eslint-disable-next-line no-fallthrough
			case 'var':
				if (WORDS.has(e.name) && e.name !== 'ask' && e.name !== 'it' && e.name !== 'today')
					this.fail(`unexpected \`${e.name}\``, e.at);
				return { k: 'var', name: e.name, at };
			case 'field':
				return {
					k: 'field',
					of: this.expr(e.of),
					name: e.name,
					...(e.safe ? { safe: true as const } : {}),
					at
				};
			case 'method':
				return {
					k: 'method',
					of: this.expr(e.of),
					// Ruby's other names (#743): `filter` is `select`, `detect` is `find`.
					name: ({ filter: 'select', detect: 'find' } as Record<string, string>)[e.name] ?? e.name,
					args: e.args ? this.args(e.args).args : [],
					...(e.block ? { block: this.block(e.name, e.block) } : {}),
					...(e.safe ? { safe: true as const } : {}),
					at
				};
			case 'call':
				return { k: 'call', name: e.name, ...this.args(e.args), at };
			case 'index':
				return { k: 'index', of: this.expr(e.of), key: this.expr(e.key), at };
			case 'bin':
				return { k: 'bin', op: e.op, a: this.expr(e.a), b: this.expr(e.b), at };
			case 'not':
				return { k: 'not', a: this.expr(e.a), at };
			case 'if':
				return this.ifExpr(e);
		}
	}

	/**
	 * `if c then a else b end` as a value (`x = if …`, `return if …`): each branch, its value as
	 * its last line, maybe after names given for it (`c = citas.first`); nothing done inside.
	 */
	private ifExpr(s: SIf): Expr {
		this.noSaid(s);
		const at = this.pos(s.at);
		const cond = this.expr(s.cond);
		const then = this.branch(s.then, s.at);
		// Its `elsif`: an `if` of its own.
		const other = s.elsif
			? this.ifExpr(s.else[0] as SIf)
			: s.hasElse
				? this.branch(s.else, s.at)
				: null;
		return { k: 'ifx', cond, then, else: other, at };
	}

	private branch(list: SStmt[], at: number): Expr {
		const stmts = this.stmts(list);
		const last = stmts.at(-1);
		if (!last || last.k !== 'expr')
			this.fail('each branch of an `if` that gives a value ends with its value', list[0]?.at ?? at);
		const lets = stmts.slice(0, -1).map((x) => {
			if (x.k !== 'let')
				this.fail(
					'inside an `if` that gives a value, only names and its value: to do something, an `if` on its own line',
					list[0]!.at
				);
			return { name: x.name, value: x.value, at: x.at };
		});
		return lets.length ? { k: 'seq', lets, value: last.e, at: last.at } : last.e;
	}

	/** `"Hay #{citas.count} citas"`: its text, and each `#{…}` read as a value. */
	private interpolated(text: string, at: Pos): Expr {
		const parts: (string | Expr)[] = [];
		let rest = text;
		for (let i = rest.indexOf('#{'); i >= 0; i = rest.indexOf('#{')) {
			if (i) parts.push(rest.slice(0, i));
			const end = closing(rest, i + 1);
			if (end < 0) throw new PizcaError(at.line, at.col, 'missing `}` of `#{…}`');
			const inner = rest.slice(i + 2, end);
			const read = readExprSyntax(inner, { line: at.line - 1, col: at.col });
			parts.push(new OrderRead(read.pos).expr(read.tree));
			rest = rest.slice(end + 1);
		}
		if (rest) parts.push(rest);
		return { k: 'str', parts, at };
	}
}

/** Where the `{` at `open` closes, past the quotes and braces inside; -1 if it does not. */
function closing(text: string, open: number) {
	let depth = 0;
	let quote: string | null = null;
	for (let i = open; i < text.length; i++) {
		const x = text[i]!;
		if (quote) {
			if (x === quote) quote = null;
		} else if (x === '"' || x === "'") quote = x;
		else if (x === '{') depth++;
		else if (x === '}' && --depth === 0) return i;
	}
	return -1;
}

/** «a day», «an event»: as English has it. */
export const an = (word: string) => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;

/** An order read; not yet checked (`checkOrder`). */
/** A list's last line as what the order comes to: a value, or each branch's of a last `if`. */
function tail(list: NowStmt[]) {
	const last = list.at(-1);
	if (last?.k === 'expr') list[list.length - 1] = { k: 'return', value: last.e, at: last.at };
	else if (last?.k === 'if') {
		tail(last.then);
		tail(last.else);
	}
}

export function readOrder(text: string): Order {
	const { tree, pos } = readOrderSyntax(text);
	return new OrderRead(pos).order(tree.keys, tree.body);
}

/**
 * Ruby's guard (#743): `return "No hay citas" if citas.empty?` and the lines after it are an `if`
 * whose `else` is those lines; so `return` stays the last of each branch.
 */
function guarded(list: SStmt[]): SStmt[] {
	const i = list.findIndex(
		(s, j) => s.k === 'if' && !s.hasElse && s.then.at(-1)?.k === 'return' && j < list.length - 1
	);
	if (i < 0) return list;
	const s = list[i] as SIf;
	return [...list.slice(0, i), { ...s, else: guarded(list.slice(i + 1)), hasElse: true }];
}

// ——— Checked against the manifest ———

/** A value's type: a field's, a record, a list of something, or what nil is. */
export type Type =
	| FieldType
	| { k: 'record'; name: string }
	| { k: 'list'; of: Type }
	| { k: 'nil' }
	/** `tally`, `group_by` (#744): each key (a text, a number, a day…) and its value. */
	| { k: 'hash'; key: Type; value: Type }
	/** One of a hash's: `max_by { |k, v| v }`, `first`; `[0]` its key, `[1]` its value. */
	| { k: 'pair'; key: Type; value: Type }
	/** `1.hour`, `fin - inicio` (#742); `days`, made only of days (`7.days`): a day ± it is a day. */
	| { k: 'duration'; days: boolean };
type Typed = { t: Type; nullable: boolean };
type HashType = Extract<Type, { k: 'hash' }>;

const bare = (t: Type) => typeName(t).replace(/^an? /, '');
const typeName = (t: Type): string =>
	t.k === 'record'
		? `${an(t.name)}`
		: t.k === 'list'
			? `a list of ${bare(t.of)}s`
			: t.k === 'nil'
				? 'nil'
				: t.k === 'duration'
					? 'a duration'
					: t.k === 'hash'
						? `a hash of ${bare(t.key)} to ${bare(t.value)}`
						: t.k === 'pair'
							? `a pair (${bare(t.key)}, ${bare(t.value)})`
							: typeSaid(t);

/** What can be a hash's key (#744): one value, not a record nor a list. */
const keyLike = (t: Type) => !['record', 'list', 'texts', 'hash', 'pair', 'nil'].includes(t.k);
/**
 * What can be written as a text (an answer, `puts`, `#{…}`): not a record nor a list of them; a
 * hash or a pair (#744) as «Ana: 3, Luis: 1», if its values can.
 */
const writable = (t: Type): boolean =>
	t.k === 'hash' || t.k === 'pair'
		? keyLike(t.value) || t.value.k === 'texts'
		: t.k === 'list'
			? t.of.k === 'pair' && writable(t.of)
			: t.k !== 'record';

/** At most this many questions to the AI in an order: each, one request (a loop's, all in one). */
export const MAX_ORDER_ASKS = 2;

/** Whether `order` is one the host can do: a `PizcaError` where it is not. */
export function checkOrder(order: Order, m: Manifest) {
	if (order.whyNot !== undefined) return;
	let asks = 0;
	const fail: (at: Pos, why: string) => never = (at, why) => {
		throw new PizcaError(at.line, at.col, why);
	};
	const scopes: Map<string, Typed>[] = [new Map()];
	const lookup = (name: string) => {
		for (let i = scopes.length - 1; i >= 0; i--)
			if (scopes[i]!.has(name)) return scopes[i]!.get(name)!;
		return null;
	};
	const define = (name: string, t: Typed, at: Pos) => {
		// `_`, Ruby's «not used» (`|_, n|`): given again, nothing lost.
		if (name === '_') return void scopes.at(-1)!.set(name, t);
		if (lookup(name)) fail(at, `\`${name}\` already has a value: give the new one another name`);
		if (name in m.collections || name in m.effects)
			fail(at, `\`${name}\` is a name of the host: choose another`);
		scopes.at(-1)!.set(name, t);
	};
	const scoped = <T>(f: () => T) => {
		scopes.push(new Map());
		try {
			return f();
		} finally {
			scopes.pop();
		}
	};
	// A day or a time is written as text: `c.day == "2026-12-10"`, `c.time > "09:00"`.
	const dated = (a: Type, b: Type) =>
		a.k === 'text' && (b.k === 'day' || b.k === 'time' || b.k === 'moment');
	const same = (a: Type, b: Type) =>
		a.k === b.k || (a.k === 'symbol' && b.k === 'symbol') || dated(a, b) || dated(b, a);
	/** `v` fits where `want` goes (a symbol of its list, a record of its kind). */
	const fits = (v: Typed, want: FieldType | Type, nullable: boolean, at: Pos, what: string) => {
		if (v.t.k === 'nil') {
			if (!nullable) fail(at, `${what} cannot be nil`);
			return;
		}
		if (want.k === 'symbol' && v.t.k === 'symbol') {
			const bad = v.t.oneOf.find((w) => !want.oneOf.includes(w));
			if (bad !== undefined) fail(at, `${what} is one of ${typeSaid(want)}, not :${bad}`);
			return;
		}
		if (want.k === 'record' && v.t.k === 'record' && want.name === v.t.name) return;
		if ((want.k === 'day' || want.k === 'time' || want.k === 'moment') && v.t.k === 'text') return;
		if (want.k === 'texts' && v.t.k === 'list' && v.t.of.k === 'text') return;
		if (want.k === 'list' && v.t.k === 'list' && same(want.of, v.t.of)) return;
		if (want.k !== v.t.k || want.k === 'record' || want.k === 'list')
			fail(at, `${what} is ${typeName(want as Type)}, not ${typeName(v.t)}`);
	};

	/** Each value checked, and what it is kept on it for the run (#742). */
	const expr = (e: Expr, inBlock: boolean): Typed => {
		const r = exprOf(e, inBlock);
		const k = r.t.k;
		if (k === 'day' || k === 'moment') e.ty = k;
		if (r.t.k === 'duration') e.ty = r.t.days ? 'days' : 'duration';
		// A pair, or a list of them, written as «Ana: 3» (#744); a hash is one at the run already.
		if (r.t.k === 'pair') e.ty = 'pair';
		if (r.t.k === 'list' && r.t.of.k === 'pair') e.ty = 'pairs';
		return r;
	};

	/** A day's, a moment's, a number's or a duration's own (#742); null, none of those. */
	const member = (e: Expr & { k: 'field' | 'method' }, of: Typed): Typed | null => {
		const args = e.k === 'method' ? e.args.length + (e.block ? 1 : 0) : 0;
		const own = (t: Type): Typed => {
			if (args) fail(e.at, `\`${e.name}\` takes nothing`);
			return { t, nullable: of.nullable };
		};
		// `c.day.between?(lunes, domingo)`: both ends included, of its kind.
		if (e.name === 'between?' && ORDERED.includes(of.t.k) && of.t.k !== 'text') {
			if (e.k !== 'method' || e.args.length !== 2 || e.block)
				fail(e.at, '`between?` takes the two ends: `between?(a, b)`');
			for (const a of e.args) {
				const v = expr(a, false);
				if (v.t.k !== 'nil' && !same(v.t, of.t))
					fail(a.at, `\`between?\`’s ends are ${typeName(of.t)}, not ${typeName(v.t)}`);
			}
			return { t: { k: 'bool' }, nullable: of.nullable };
		}
		// Rails' `present?` and `blank?` (#743): not nil nor empty, of anything.
		if (e.name === 'present?' || e.name === 'blank?') {
			if (args) fail(e.at, `\`${e.name}\` takes nothing`);
			return { t: { k: 'bool' }, nullable: false };
		}
		if (of.t.k === 'text') {
			if (TEXT_METHODS.includes(e.name)) return own({ k: 'text' });
			// Its letters (#744), as Ruby: `c.title.size`.
			if (e.name === 'size' || e.name === 'length') return own({ k: 'number' });
			if (e.name === 'start_with?' || e.name === 'end_with?') {
				if (e.k !== 'method' || e.args.length !== 1 || e.block)
					fail(e.at, `\`${e.name}\` takes its text: \`${e.name}("…")\``);
				fits(expr(e.args[0]!, false), { k: 'text' }, false, e.args[0]!.at, `\`${e.name}\`’s text`);
				return { t: { k: 'bool' }, nullable: of.nullable };
			}
		}
		if (of.t.k === 'number') {
			if (NUMBER_METHODS.includes(e.name)) return own({ k: 'number' });
			if (NUMBER_ASKS.includes(e.name)) return own({ k: 'bool' });
			if (e.name === 'clamp') {
				if (e.k !== 'method' || e.args.length !== 2 || e.block)
					fail(e.at, '`clamp` takes the two ends: `clamp(0, 10)`');
				for (const a of e.args)
					fits(expr(a, false), { k: 'number' }, false, a.at, '`clamp`’s ends');
				return { t: { k: 'number' }, nullable: of.nullable };
			}
		}
		if (of.t.k === 'text') {
			if (e.name === 'to_i' || e.name === 'to_f') return own({ k: 'number' });
			if (e.name === 'split') {
				if (e.k === 'method' && (e.args.length > 1 || e.block))
					fail(e.at, '`split` takes what goes between: `split(",")`');
				const sep = e.k === 'method' ? e.args[0] : undefined;
				if (sep) fits(expr(sep, false), { k: 'text' }, false, sep.at, '`split`’s text');
				return { t: { k: 'texts' }, nullable: of.nullable };
			}
			if (e.name === 'truncate') {
				if (e.k !== 'method' || e.args.length !== 1 || e.block)
					fail(e.at, '`truncate` takes how many letters: `truncate(80)`');
				fits(
					expr(e.args[0]!, false),
					{ k: 'number' },
					false,
					e.args[0]!.at,
					'`truncate`’s letters'
				);
				return { t: { k: 'text' }, nullable: of.nullable };
			}
		}
		const d = DURATIONS[e.name];
		if (of.t.k === 'number' && d) return own({ k: 'duration', days: d.days });
		// `2.hours.from_now`, `3.days.ago`: from the moment the order runs.
		if (of.t.k === 'duration' && (e.name === 'from_now' || e.name === 'ago'))
			return own({ k: 'moment' });
		if (of.t.k === 'day' || of.t.k === 'moment') {
			if (NOW_ASKS.includes(e.name) || (WEEKDAY_ASKS as readonly string[]).includes(e.name))
				return own({ k: 'bool' });
			if (e.name === 'beginning_of_day' || e.name === 'end_of_day') return own({ k: 'moment' });
		}
		if (of.t.k === 'day' && (DAY_METHODS as readonly string[]).includes(e.name))
			return own({ k: 'day' });
		if (of.t.k === 'moment') {
			if (e.name === 'day') return own({ k: 'day' });
			if (e.name === 'time') return own({ k: 'time' });
			if (e.name === 'when') return own({ k: 'text' });
		}
		if (of.t.k === 'duration' && (e.name === 'in_minutes' || e.name === 'in_hours'))
			return own({ k: 'number' });
		return null;
	};

	const exprOf = (e: Expr, inBlock: boolean): Typed => {
		switch (e.k) {
			case 'lit':
				if (e.v === null) return { t: { k: 'nil' }, nullable: true };
				if (e.sym) return { t: { k: 'symbol', oneOf: [e.v as string] }, nullable: false };
				return {
					t:
						typeof e.v === 'number'
							? { k: 'number' }
							: typeof e.v === 'boolean'
								? { k: 'bool' }
								: { k: 'text' },
					nullable: false
				};
			case 'str':
				for (const p of e.parts) {
					if (typeof p === 'string') continue;
					const v = expr(p, inBlock);
					if ((v.t.k === 'hash' || v.t.k === 'pair' || v.t.k === 'list') && !writable(v.t))
						fail(p.at, `${typeName(v.t)} cannot go in a text: say what of each, with \`map\``);
				}
				return { t: { k: 'text' }, nullable: false };
			case 'list': {
				const items = e.items.map((x) => expr(x, inBlock));
				const first = items[0]?.t ?? { k: 'text' };
				for (const [i, it] of items.entries())
					if (!same(it.t, first)) fail(e.items[i]!.at, 'all the items of a list are of one kind');
				return {
					t: first.k === 'text' ? { k: 'texts' } : { k: 'list', of: first },
					nullable: false
				};
			}
			case 'var': {
				if (e.name === 'today') return { t: { k: 'day' }, nullable: false };
				if (e.name === 'Time.now') return { t: { k: 'moment' }, nullable: false };
				const v = lookup(e.name);
				if (!v)
					fail(
						e.at,
						e.name in m.collections
							? `\`${e.name}\` needs its brackets: \`${e.name}(…)\``
							: `\`${e.name}\` has no value here${e.name === 'it' ? ' (`it` is only inside a block)' : ''}`
					);
				return v;
			}
			case 'field': {
				const of = expr(e.of, inBlock);
				if (of.t.k === 'hash' && e.name !== 'present?' && e.name !== 'blank?')
					return hashMethod(e, of as Typed & { t: HashType }, inBlock);
				if (of.t.k === 'pair' && (e.name === 'first' || e.name === 'last'))
					return { t: e.name === 'first' ? of.t.key : of.t.value, nullable: of.nullable };
				if (
					(of.t.k === 'list' || of.t.k === 'texts') &&
					e.name !== 'present?' &&
					e.name !== 'blank?'
				)
					return listMethod(e, of, inBlock);
				const mine = member(e, of);
				if (mine) return mine;
				if (of.t.k !== 'record') fail(e.at, `${typeName(of.t)} has no \`${e.name}\``);
				const rec = m.records[of.t.name]!;
				const f = rec.fields[e.name];
				if (!f)
					fail(
						e.at,
						`${an(of.t.name)} has no \`${e.name}\`; it has ${Object.keys(rec.fields)
							.map((x) => `\`${x}\``)
							.join(', ')}`
					);
				return { t: f.type, nullable: !!f.nullable || of.nullable };
			}
			case 'method': {
				const of = expr(e.of, inBlock);
				if (of.t.k === 'hash' && e.name !== 'present?' && e.name !== 'blank?')
					return hashMethod(e, of as Typed & { t: HashType }, inBlock);
				if (
					of.t.k === 'pair' &&
					(e.name === 'first' || e.name === 'last') &&
					!e.args.length &&
					!e.block
				)
					return { t: e.name === 'first' ? of.t.key : of.t.value, nullable: of.nullable };
				if (
					(of.t.k === 'list' || of.t.k === 'texts') &&
					e.name !== 'present?' &&
					e.name !== 'blank?'
				)
					return listMethod(e, of, inBlock);
				const mine = member(e, of);
				if (mine) return mine;
				if (of.t.k === 'number' && e.name === 'round') {
					if (e.args.length > 1) fail(e.at, '`round` takes how many decimals');
					if (e.args[0])
						fits(
							expr(e.args[0], inBlock),
							{ k: 'number' },
							false,
							e.args[0].at,
							'`round`’s decimals'
						);
					return { t: { k: 'number' }, nullable: of.nullable };
				}
				if (of.t.k === 'text' && e.name === 'include?' && e.args.length === 1) {
					fits(expr(e.args[0]!, inBlock), { k: 'text' }, false, e.args[0]!.at, '`include?`’s text');
					return { t: { k: 'bool' }, nullable: of.nullable };
				}
				fail(e.at, `${typeName(of.t)} has no \`${e.name}\``);
				break;
			}
			case 'call': {
				if (e.name === 'ask') return askOf(e, inBlock);
				const c = m.collections[e.name];
				if (!c)
					fail(
						e.at,
						e.name in m.effects
							? `\`${e.name}\` does something: it goes alone on its line, not as a value`
							: `unknown \`${e.name}\`; what can be read: ${Object.keys(m.collections).join(', ')}`
					);
				// One that takes a single value, given without its name (`proton(w.steam_app)`): that
				// one, as Ruby would read a method of one argument. Written into the call, for the run.
				const only = Object.keys(c.args);
				if (e.args.length === 1 && only.length === 1 && !Object.keys(e.kw).length) {
					e.kw = { [only[0]!]: e.args[0]! };
					e.args = [];
				}
				if (e.args.length)
					fail(
						e.at,
						`\`${e.name}\` takes only named values: ${only.map((k) => `${k}:`).join(', ')}`
					);
				for (const [k, v] of Object.entries(e.kw)) {
					const a = c.args[k];
					if (!a)
						fail(
							v.at,
							`\`${e.name}\` does not take \`${k}\`; it takes ${Object.keys(c.args).join(', ')}`
						);
					fits(expr(v, inBlock), a.type, false, v.at, `\`${k}\``);
				}
				for (const [k, a] of Object.entries(c.args))
					if (!a.optional && !(k in e.kw)) fail(e.at, `\`${e.name}\` needs \`${k}:\``);
				return { t: { k: 'list', of: { k: 'record', name: c.of } }, nullable: false };
			}
			case 'index':
				return indexOf(e, inBlock);
			case 'bin': {
				const a = expr(e.a, inBlock);
				const b = expr(e.b, inBlock);
				if (['+', '-', '*', '/', '%'].includes(e.op)) return arithmetic(e, a, b);
				// `x || "por defecto"` (#743): the first that is not nil (nor false), as Ruby.
				if (e.op === 'or' && a.t.k !== 'bool' && a.t.k !== 'nil') {
					if (b.t.k !== 'nil' && !same(a.t, b.t))
						fail(e.at, `\`||\` gives ${typeName(a.t)} or what goes after it: not ${typeName(b.t)}`);
					e.value = true;
					return { t: a.t, nullable: b.nullable || b.t.k === 'nil' };
				}
				if (e.op === 'and' || e.op === 'or') {
					fits(a, { k: 'bool' }, true, e.a.at, `\`${e.op}\``);
					fits(b, { k: 'bool' }, true, e.b.at, `\`${e.op}\``);
				} else if (a.t.k !== 'nil' && b.t.k !== 'nil') {
					if (!same(a.t, b.t)) fail(e.at, `cannot compare ${typeName(a.t)} with ${typeName(b.t)}`);
					if (['<', '>', '<=', '>='].includes(e.op) && !ORDERED.includes(a.t.k))
						fail(e.at, `\`${e.op}\` compares numbers, days or times`);
				}
				return { t: { k: 'bool' }, nullable: a.nullable || b.nullable };
			}
			case 'not':
				fits(expr(e.a, inBlock), { k: 'bool' }, true, e.a.at, '`not`');
				return { t: { k: 'bool' }, nullable: false };
			case 'seq':
				return scoped(() => {
					for (const l of e.lets) define(l.name, expr(l.value, inBlock), l.at);
					return expr(e.value, inBlock);
				});
			case 'ifx': {
				fits(expr(e.cond, inBlock), { k: 'bool' }, true, e.cond.at, 'an `if`’s condition');
				const a = expr(e.then, inBlock);
				const b: Typed = e.else ? expr(e.else, inBlock) : { t: { k: 'nil' }, nullable: true };
				if (a.t.k === 'nil') return { t: b.t, nullable: true };
				if (b.t.k === 'nil') return { t: a.t, nullable: true };
				if (!same(a.t, b.t))
					fail(
						e.at,
						`the branches of an \`if\` give different things: ${typeName(a.t)} and ${typeName(b.t)}`
					);
				return { t: a.t, nullable: a.nullable || b.nullable };
			}
		}
	};

	const blockValue = (e: Expr & { k: 'method' | 'field' }, item: Typed) => {
		if (e.k !== 'method' || !e.block)
			fail(e.at, `\`${e.name}\` needs its block: \`${e.name} { |x| … }\``);
		const body = e.block.body[0];
		if (!body || body.k !== 'expr') fail(e.at, `\`${e.name}\`’s block is one value`);
		return scoped(() => {
			params(e.block!.param, e.block!.param2, item, e.at);
			return expr(body.e, true);
		});
	};

	/** A block's names: `|x|` each item; `|k, v|` (#744), each pair's key and value. */
	const params = (param: string, param2: string | undefined, item: Typed, at: Pos) => {
		if (param2 === undefined) return define(param, item, at);
		if (item.t.k !== 'pair')
			fail(
				at,
				`\`|${param}, ${param2}|\` goes over a hash’s pairs; here each is ${typeName(item.t)}`
			);
		define(param, { t: item.t.key, nullable: true }, at);
		define(param2, { t: item.t.value, nullable: false }, at);
	};

	/**
	 * `x[k]` (#744): a hash's value by its key (nil if none); a list's item by its place, from 0
	 * (`-1` the last; nil past its end); a pair's key (`[0]`) or value (`[1]`).
	 */
	const indexOf = (e: Expr & { k: 'index' }, inBlock: boolean): Typed => {
		const of = expr(e.of, inBlock);
		const key = expr(e.key, inBlock);
		if (of.t.k === 'hash') {
			fits(key, of.t.key, true, e.key.at, 'the key');
			return { t: of.t.value, nullable: true };
		}
		if (of.t.k === 'pair') {
			const i = e.key.k === 'lit' ? e.key.v : null;
			if (i !== 0 && i !== 1 && i !== -1)
				fail(e.key.at, 'a pair has `[0]`, its key, and `[1]`, its value');
			return { t: i === 0 ? of.t.key : of.t.value, nullable: of.nullable };
		}
		if (of.t.k === 'list' || of.t.k === 'texts') {
			fits(key, { k: 'number' }, false, e.key.at, 'a list’s place');
			return { t: of.t.k === 'texts' ? { k: 'text' } : of.t.of, nullable: true };
		}
		fail(
			e.at,
			`${typeName(of.t)} has no \`[…]\`: a hash has, by its key, and a list, by its place`
		);
	};

	/**
	 * A hash's (#744): its keys, its values, a value by its key; what a list does, on its pairs,
	 * as Ruby's Enumerable (`sort_by { |k, v| v }` a list of pairs; `select`, `reject`, a hash).
	 */
	const hashMethod = (
		e: Expr & { k: 'method' | 'field' },
		of: Typed & { t: HashType },
		inBlock: boolean
	): Typed => {
		const { key, value } = of.t;
		const args = e.k === 'method' ? e.args : [];
		const block = e.k === 'method' && e.block;
		const nothing = () => {
			if (args.length || block) fail(e.at, `\`${e.name}\` takes nothing`);
		};
		const listOf = (t: Type): Type => (t.k === 'text' ? { k: 'texts' } : { k: 'list', of: t });
		switch (e.name) {
			case 'keys':
				nothing();
				return { t: listOf(key), nullable: of.nullable };
			case 'values':
				nothing();
				return { t: listOf(value), nullable: of.nullable };
			case 'to_a':
				nothing();
				return { t: { k: 'list', of: { k: 'pair', key, value } }, nullable: of.nullable };
			case 'to_h':
				nothing();
				return of;
			case 'key?':
			case 'has_key?':
			case 'include?': {
				if (args.length !== 1 || block)
					fail(e.at, `\`${e.name}\` takes the key: \`${e.name}("Ana")\``);
				const k = expr(args[0]!, inBlock);
				fits(k, key, true, args[0]!.at, 'the key');
				return { t: { k: 'bool' }, nullable: k.nullable };
			}
			case 'transform_values': {
				const v = blockValue(e, { t: value, nullable: false });
				return { t: { k: 'hash', key, value: v.t }, nullable: of.nullable };
			}
		}
		if (!HASH_METHODS.includes(e.name))
			fail(
				e.at,
				`a hash has no \`${e.name}\`; it has ${HASH_METHODS.map((x) => `\`${x}\``).join(', ')}`
			);
		const pairs: Typed = {
			t: { k: 'list', of: { k: 'pair', key, value } },
			nullable: of.nullable
		};
		const got = listMethod(e, pairs, inBlock);
		return e.name === 'select' || e.name === 'reject' ? of : got;
	};

	/**
	 * `+ - * /` (#711), as Ruby: numbers with numbers; texts put together with `+`; a day and a number
	 * of days, a day after or before; a day minus a day, the days between. nil on either side: nil.
	 */
	const arithmetic = (e: Expr & { k: 'bin' }, a: Typed, b: Typed): Typed => {
		const nullable = a.nullable || b.nullable || a.t.k === 'nil' || b.t.k === 'nil';
		if (a.t.k === 'nil' || b.t.k === 'nil') {
			const other = a.t.k === 'nil' ? b.t : a.t;
			return { t: other.k === 'nil' ? { k: 'number' } : other, nullable: true };
		}
		const x = a.t.k;
		const y = b.t.k;
		if (x === 'number' && y === 'number') return { t: { k: 'number' }, nullable };
		if (e.op === '%') fail(e.at, '`%` is the remainder of numbers: `n % 2`');
		if (e.op === '+' && x === 'text' && y === 'text') return { t: { k: 'text' }, nullable };
		if (x === 'day' && y === 'number' && (e.op === '+' || e.op === '-'))
			return { t: { k: 'day' }, nullable };
		if (x === 'day' && y === 'day' && e.op === '-') return { t: { k: 'number' }, nullable };
		// Moments and durations (#742), as Rails: `x.at - 1.hour`, `fin - inicio`, `today + 9.hours`.
		const sum = e.op === '+' || e.op === '-';
		const dur = (t: Type) => t.k === 'duration';
		const days = (t: Type) => t.k === 'duration' && t.days;
		if (sum && x === 'moment' && dur(b.t)) return { t: { k: 'moment' }, nullable };
		if (e.op === '+' && dur(a.t) && y === 'moment') return { t: { k: 'moment' }, nullable };
		if (e.op === '-' && x === 'moment' && y === 'moment')
			return { t: { k: 'duration', days: false }, nullable };
		// A day ± days is a day; ± hours or minutes, a moment from its start.
		if (sum && x === 'day' && dur(b.t))
			return { t: days(b.t) ? { k: 'day' } : { k: 'moment' }, nullable };
		if (sum && dur(a.t) && dur(b.t))
			return { t: { k: 'duration', days: days(a.t) && days(b.t) }, nullable };
		if (
			(e.op === '*' && dur(a.t) && y === 'number') ||
			(e.op === '*' && x === 'number' && dur(b.t))
		)
			return { t: { k: 'duration', days: false }, nullable };
		if (e.op === '/' && dur(a.t) && y === 'number')
			return { t: { k: 'duration', days: false }, nullable };
		const timed = [x, y].some((k) => k === 'moment' || k === 'time' || k === 'duration');
		fail(
			e.at,
			e.op === '+' && (x === 'text' || y === 'text')
				? `\`${e.op}\` with texts: put them together inside one text, "#{a} #{b}"`
				: timed
					? `cannot \`${e.op}\` ${typeName(a.t)} and ${typeName(b.t)}: a moment ± a duration (\`1.hour\`, \`30.minutes\`), a moment - a moment, durations together; a time alone ("HH:MM") is not added to, use a moment`
					: `cannot \`${e.op}\` ${typeName(a.t)} and ${typeName(b.t)}: numbers with numbers, a day ± a number of days, a day - a day`
		);
	};

	const listMethod = (e: Expr & { k: 'method' | 'field' }, of: Typed, inBlock: boolean): Typed => {
		const item: Typed = {
			t: of.t.k === 'texts' ? { k: 'text' } : (of.t as { of: Type }).of,
			nullable: false
		};
		const args = e.k === 'method' ? e.args : [];
		switch (e.name) {
			case 'count':
				// `count { |c| … }`: how many the block says yes for.
				if (e.k === 'method' && e.block)
					fits(blockValue(e, item), { k: 'bool' }, true, e.at, '`count`’s block');
				// `count("Ana")`: how many are that one.
				else if (args.length === 1) {
					const w = expr(args[0]!, inBlock);
					if (w.t.k !== 'nil' && !same(w.t, item.t))
						fail(args[0]!.at, `\`count\` counts ${typeName(item.t)}s, not ${typeName(w.t)}`);
				} else if (args.length)
					fail(e.at, '`count` takes a block (`count { |x| … }`) or what to count (`count("Ana")`)');
				return { t: { k: 'number' }, nullable: false };
			case 'all?':
			case 'none?':
				if (e.k !== 'method' || !e.block)
					fail(e.at, `\`${e.name}\` takes a block: \`${e.name} { |x| … }\``);
				fits(blockValue(e, item), { k: 'bool' }, true, e.at, `\`${e.name}\`’s block`);
				// One not known and none to decide it: not known.
				return { t: { k: 'bool' }, nullable: true };
			case 'find':
				fits(blockValue(e, item), { k: 'bool' }, true, e.at, '`find`’s block');
				return { t: item.t, nullable: true };
			case 'include?': {
				if (args.length !== 1 || (e.k === 'method' && e.block))
					fail(e.at, '`include?` takes what to look for: `include?("Luis")`');
				if (item.t.k === 'record')
					fail(e.at, '`include?` looks for a value: `any? { |x| x.title == "…" }`');
				const w = expr(args[0]!, inBlock);
				fits(w, item.t, true, args[0]!.at, '`include?`’s value');
				return { t: { k: 'bool' }, nullable: w.nullable };
			}
			case 'take':
			case 'drop':
				if (args.length !== 1 || (e.k === 'method' && e.block))
					fail(e.at, `\`${e.name}\` takes how many: \`${e.name}(3)\``);
			// falls through: as `first(3)`, a list.
			case 'first':
			case 'last':
				// `first(3)`: a list of the first three; without it, the first one (or nil).
				if (args.length) {
					if (args.length > 1) fail(e.at, `\`${e.name}\` takes how many`);
					fits(
						expr(args[0]!, inBlock),
						{ k: 'number' },
						false,
						args[0]!.at,
						`\`${e.name}\`’s how many`
					);
					return { t: of.t, nullable: false };
				}
				return { t: item.t, nullable: true };
			case 'sum': {
				// Of numbers, or of what the block gives for each (`sum { |w| w.price }`).
				const v = e.k === 'method' && e.block ? blockValue(e, item) : item;
				if (v.t.k !== 'number')
					fail(
						e.at,
						item.t.k === 'record'
							? '`sum` adds numbers: `sum { |x| x.price }`'
							: `\`sum\` adds numbers, not ${typeName(v.t)}`
					);
				return { t: { k: 'number' }, nullable: v.nullable };
			}
			case 'min':
			case 'max':
			case 'sort':
				if (e.k === 'method' && e.block)
					fail(e.at, `\`${e.name}\` takes no block: \`${e.name}_by { |x| … }\``);
				if (!ORDERED.includes(item.t.k))
					fail(
						e.at,
						item.t.k === 'record'
							? `\`${e.name}\` of records: \`${e.name === 'sort' ? 'sort' : e.name}_by { |x| x.price }\``
							: `\`${e.name}\` puts in order numbers, days, times or texts, not ${typeName(item.t)}`
					);
				// `max(3)`: the three greatest, the greatest first.
				if (args.length && e.name !== 'sort') {
					if (args.length > 1) fail(e.at, `\`${e.name}\` takes how many`);
					fits(
						expr(args[0]!, inBlock),
						{ k: 'number' },
						false,
						args[0]!.at,
						`\`${e.name}\`’s how many`
					);
					return of;
				}
				return e.name === 'sort' ? of : { t: item.t, nullable: true };
			case 'min_by':
			case 'max_by':
			case 'sort_by': {
				const v = blockValue(e, item);
				if (!ORDERED.includes(v.t.k))
					fail(
						e.at,
						`\`${e.name}\` orders by a number, a day, a time or a text, not ${typeName(v.t)}`
					);
				return e.name === 'sort_by' ? of : { t: item.t, nullable: true };
			}
			case 'reverse':
			case 'uniq':
			case 'compact':
				if (args.length || (e.k === 'method' && e.block)) fail(e.at, `\`${e.name}\` takes nothing`);
				return of;
			case 'sample':
				// One at random, chosen once when the order is planned.
				if (args.length || (e.k === 'method' && e.block)) fail(e.at, '`sample` takes nothing');
				return { t: item.t, nullable: true };
			case 'flat_map': {
				// Each one's list, all in one: `c.people` of each.
				const v = blockValue(e, item);
				if (v.t.k !== 'list' && v.t.k !== 'texts')
					fail(e.at, `\`flat_map\`’s block gives a list, not ${typeName(v.t)}: else \`map\``);
				return { t: v.t, nullable: false };
			}
			case 'size':
			case 'length':
				if (args.length || (e.k === 'method' && e.block))
					fail(e.at, `\`${e.name}\` takes nothing; to count some, \`count { |x| … }\``);
				return { t: { k: 'number' }, nullable: false };
			case 'empty?':
			case 'any?':
				if (e.name === 'any?' && e.k === 'method' && e.block) {
					fits(blockValue(e, item), { k: 'bool' }, true, e.at, '`any?`’s block');
				}
				return { t: { k: 'bool' }, nullable: false };
			case 'tally':
				// How many of each (#744): «Ana» 3 times, «Luis» once.
				if (args.length || (e.k === 'method' && e.block)) fail(e.at, '`tally` takes nothing');
				if (!keyLike(item.t))
					fail(
						e.at,
						`\`tally\` counts values, not ${typeName(item.t)}s: \`map { |x| x.title }.tally\` first`
					);
				return { t: { k: 'hash', key: item.t, value: { k: 'number' } }, nullable: false };
			case 'group_by': {
				// Each key the block gives, with the items that give it (#744).
				const k = blockValue(e, item);
				if (!keyLike(k.t))
					fail(
						e.at,
						`\`group_by\` groups by a value (a text, a number, a day…), not ${typeName(k.t)}`
					);
				return { t: { k: 'hash', key: k.t, value: of.t }, nullable: false };
			}
			case 'to_h':
				// A list of pairs back to a hash (#744): `sort_by { |k, v| -v }.to_h`.
				if (args.length || (e.k === 'method' && e.block)) fail(e.at, '`to_h` takes nothing');
				if (item.t.k !== 'pair')
					fail(e.at, `\`to_h\` makes a hash of pairs, not of ${typeName(item.t)}s`);
				return { t: { k: 'hash', key: item.t.key, value: item.t.value }, nullable: false };
			case 'join':
				// As Ruby's: each one as text (a symbol, a number, a day…); a record or a list, not.
				if (
					item.t.k === 'record' ||
					item.t.k === 'list' ||
					item.t.k === 'texts' ||
					item.t.k === 'pair' ||
					item.t.k === 'hash'
				)
					fail(e.at, '`join` puts values together: `map { |x| x.title }.join(", ")` first');
				if (args.length > 1) fail(e.at, '`join` takes its separator');
				if (args[0])
					fits(expr(args[0], inBlock), { k: 'text' }, false, args[0].at, '`join`’s separator');
				return { t: { k: 'text' }, nullable: false };
			case 'map':
			case 'collect': {
				const v = blockValue(e, item);
				return { t: v.t.k === 'text' ? { k: 'texts' } : { k: 'list', of: v.t }, nullable: false };
			}
			case 'select':
			case 'reject': {
				fits(blockValue(e, item), { k: 'bool' }, true, e.at, `\`${e.name}\`’s block`);
				return of;
			}
			case 'each':
				fail(e.at, '`each` does something: it goes alone on its line');
		}
		if (item.t.k === 'record' && e.name in (m.records[item.t.name]?.fields ?? {}))
			fail(
				e.at,
				`a list has no \`${e.name}\`: each of its items has; use \`map { |x| x.${e.name} }\` or \`each\``
			);
		fail(
			e.at,
			`a list has no \`${e.name}\`; it has ${[...LIST_METHODS].map((x) => `\`${x}\``).join(', ')}`
		);
	};

	const askOf = (e: Expr & { k: 'call' }, inBlock: boolean): Typed => {
		if (++asks > MAX_ORDER_ASKS) fail(e.at, `at most ${MAX_ORDER_ASKS} \`ask\` in an order`);
		const q = e.args[0];
		if (!q || e.args.length > 1) fail(e.at, '`ask` takes the question, as a quoted string');
		fits(expr(q, inBlock), { k: 'text' }, false, q.at, 'the question');
		const as = e.kw.as;
		const returns = as?.k === 'lit' && as.sym ? as.v : null;
		if (returns !== 'yes_no' && returns !== 'number' && returns !== 'choice')
			fail(e.at, '`ask` needs `as:`, one of :yes_no, :number, :choice');
		const choices = e.kw.choices;
		if ((returns === 'choice') !== !!choices)
			fail(e.at, '`choices:` goes only with `as: :choice`, a list of texts');
		if (choices) fits(expr(choices, inBlock), { k: 'texts' }, false, choices.at, '`choices`');
		const about = e.kw.about;
		if (about) {
			const a = expr(about, inBlock);
			if (a.t.k !== 'record') fail(about.at, '`about:` is one record: what the question is about');
			if (!Object.values(m.records[a.t.name]!.fields).some((f) => f.toAi))
				fail(about.at, `nothing of ${an(a.t.name)} can go to the AI`);
		}
		for (const k of Object.keys(e.kw))
			if (!['as', 'choices', 'about'].includes(k))
				fail(e.kw[k]!.at, `\`ask\` does not take \`${k}\``);
		void inBlock;
		return {
			t:
				returns === 'yes_no'
					? { k: 'bool' }
					: returns === 'number'
						? { k: 'number' }
						: { k: 'text' },
			nullable: true
		};
	};

	const effect = (s: NowStmt & { k: 'effect' }) => {
		const d = m.effects[s.name];
		if (!d)
			fail(
				s.at,
				s.name in m.collections
					? `\`${s.name}(…)\` reads, it does nothing: give it a name (\`x = ${s.name}(…)\`)`
					: `unknown \`${s.name}\`; what can be done: ${Object.keys(m.effects).join(', ')}`
			);
		const pos = [...s.args];
		if (d.target) {
			const t = pos.shift();
			if (!t)
				fail(
					s.at,
					`\`${s.name}\` needs ${d.target.many ? `${an(d.target.record)} or a list of them` : `${an(d.target.record)}`} first`
				);
			const v = expr(t, false);
			const many = v.t.k === 'list' && v.t.of.k === 'record' && v.t.of.name === d.target.record;
			if (!(v.t.k === 'record' && v.t.name === d.target.record) && !(many && d.target.many))
				fail(
					t.at,
					`\`${s.name}\` acts on ${d.target.many ? `${an(d.target.record)} or a list of them` : `one ${d.target.record}`}, not ${typeName(v.t)}`
				);
		}
		if (d.positional) {
			const p = pos.shift();
			if (p) {
				if (d.positional in s.kw) fail(p.at, `\`${d.positional}\` given twice`);
				fits(
					expr(p, false),
					d.args[d.positional]!.type,
					false,
					p.at,
					`\`${s.name}\`’s ${d.positional}`
				);
			}
		}
		if (pos.length) fail(pos[0]!.at, `\`${s.name}\` takes no more values without a name`);
		for (const [k, v] of Object.entries(s.kw)) {
			const a = d.args[k];
			if (!a)
				fail(
					v.at,
					`\`${s.name}\` does not take \`${k}\`; it takes ${Object.keys(d.args).join(', ')}`
				);
			fits(expr(v, false), a.type, !!a.optional, v.at, `\`${k}\``);
		}
		for (const [k, a] of Object.entries(d.args))
			if (
				!a.optional &&
				!(k in s.kw) &&
				!(k === d.positional && s.args.length > (d.target ? 1 : 0))
			)
				fail(s.at, `\`${s.name}\` needs \`${k}\``);
	};

	const stmts = (list: NowStmt[], inSupervised: boolean, tail = false) => {
		for (const s of list) {
			switch (s.k) {
				case 'let':
					if (inSupervised)
						fail(s.at, '`supervised` holds only what is done: give values a name before it');
					define(s.name, expr(s.value, false), s.at);
					break;
				case 'if':
					if (inSupervised)
						fail(s.at, '`supervised` holds only what is done: an `if` goes outside it');
					fits(expr(s.cond, false), { k: 'bool' }, true, s.cond.at, 'an `if`’s condition');
					// The order's last `if`: its branches may end with what it comes to.
					scoped(() => stmts(s.then, false, tail && s === list.at(-1)));
					scoped(() => stmts(s.else, false, tail && s === list.at(-1)));
					break;
				case 'each': {
					const of = expr(s.of, false);
					if (of.t.k !== 'list' && of.t.k !== 'texts' && of.t.k !== 'hash')
						fail(s.of.at, `\`each\` goes over a list or a hash, not ${typeName(of.t)}`);
					const item: Type =
						of.t.k === 'texts'
							? { k: 'text' }
							: of.t.k === 'hash'
								? { k: 'pair', key: of.t.key, value: of.t.value }
								: (of.t as { of: Type }).of;
					scoped(() => {
						params(s.param, s.param2, { t: item, nullable: false }, s.at);
						stmts(s.body, inSupervised);
					});
					break;
				}
				case 'effect':
					effect(s);
					break;
				case 'set': {
					const of = expr(s.target.of, false);
					if (of.t.k === 'list')
						fail(
							s.at,
							`a list has no \`${s.target.name}\` to set: set each one's (\`each { it.${s.target.name} = … }\`)`
						);
					if (of.t.k !== 'record') fail(s.at, `${typeName(of.t)} has no \`${s.target.name}\``);
					const f = m.records[of.t.name]!.fields[s.target.name];
					if (!f) fail(s.at, `${an(of.t.name)} has no \`${s.target.name}\``);
					if (!f.writable) fail(s.at, `\`${s.target.name}\` of ${an(of.t.name)} cannot be set`);
					fits(expr(s.value, false), f.type, !!f.nullable, s.value.at, `\`${s.target.name}\``);
					break;
				}
				case 'supervised':
					stmts(s.body, true);
					break;
				case 'puts': {
					const v = expr(s.value, false);
					if (!writable(v.t))
						fail(
							s.value.at,
							`\`puts\` says a text or a number, not ${typeName(v.t)}: say what of it, as a text with #{…}`
						);
					break;
				}
				case 'return': {
					if (!tail || s !== list.at(-1))
						fail(
							s.at,
							'`return` goes once, as the last line of the order (or of a branch of its last `if`)'
						);
					const v = expr(s.value, false);
					// An answer: a text, a number, yes or no, a day, a hash of them (#744); not a whole record.
					if (v.t.k === 'nil' || !writable(v.t))
						fail(
							s.value.at,
							`what the order comes to is an answer (a text, a number…), not ${typeName(v.t)}: say what of it, as a text with #{…}`
						);
					break;
				}
				case 'expr':
					fail(
						s.at,
						'a value alone does nothing here: give it a name (`x = …`), do something with it, or put it as the last line to answer with it'
					);
			}
		}
	};
	stmts(order.body, false, true);
	if (!order.body.length) throw new PizcaError(1, 1, 'an order needs something to do');
}

/** An order read and checked: what `askPizca` takes to read the AI's. */
export const readCheckedOrder = (m: Manifest) => (text: string) => {
	const order = readOrder(text);
	checkOrder(order, m);
	return order;
};
