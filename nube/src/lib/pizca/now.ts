import { lex, PizcaError, type Tok } from './parse.ts';
import { typeSaid, type FieldType, type Manifest } from './manifest.ts';

/**
 * Pizca's orders (#711, phase 5): `now do … end`, done once (by voice, a chat), with variables,
 * the host's collections and loops over them. Read here into their statements and checked against
 * the host's manifest: names given once, seen in their block, fields and methods that exist, the
 * effects it has. Anything else, a `PizcaError` saying where, for the AI to write it again.
 */

export interface Pos {
	line: number;
	col: number;
}

export type Expr =
	| { k: 'lit'; v: string | number | boolean | null; sym?: boolean; at: Pos }
	| { k: 'str'; parts: (string | Expr)[]; at: Pos }
	| { k: 'list'; items: Expr[]; at: Pos }
	| { k: 'var'; name: string; at: Pos }
	| { k: 'field'; of: Expr; name: string; at: Pos }
	| { k: 'method'; of: Expr; name: string; args: Expr[]; block?: Block; at: Pos }
	| { k: 'call'; name: string; args: Expr[]; kw: Record<string, Expr>; at: Pos }
	| { k: 'bin'; op: BinOp; a: Expr; b: Expr; at: Pos }
	| { k: 'not'; a: Expr; at: Pos }
	/** `if c then a elsif d then b else e end` as a value, as Ruby: without `else`, nil. */
	| { k: 'ifx'; cond: Expr; then: Expr; else: Expr | null; at: Pos }
	/** A branch of an `if` that gives a value: names given first, then its value (its last line). */
	| { k: 'seq'; lets: { name: string; value: Expr; at: Pos }[]; value: Expr; at: Pos };

export type BinOp = '==' | '!=' | '<' | '>' | '<=' | '>=' | 'and' | 'or' | '+' | '-' | '*' | '/';

/** `{ |c| … }` or `do |c| … end`; without `|c|`, Ruby's `it`. */
export interface Block {
	param: string;
	body: NowStmt[];
}

export type NowStmt =
	| { k: 'let'; name: string; value: Expr; at: Pos }
	| { k: 'if'; cond: Expr; then: NowStmt[]; else: NowStmt[]; at: Pos }
	| { k: 'each'; of: Expr; param: string; body: NowStmt[]; at: Pos }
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
	'reverse'
]);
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
	'sort_by'
]);
/** What can be put in order (`<`, `sort`, `min`): numbers, days, times, texts. */
const ORDERED = ['number', 'day', 'time', 'text'];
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

const shown = (t: Tok) =>
	t.t === 'eof' ? 'the end' : t.t === 'nl' ? 'the end of the line' : `\`${String(t.v)}\``;

class NowParser {
	private i = 0;
	constructor(
		private toks: Tok[],
		private shift: Pos = { line: 0, col: 0 }
	) {}

	private get tok() {
		return this.toks[this.i]!;
	}
	private pos(t: Tok = this.tok): Pos {
		return { line: t.line + this.shift.line, col: t.col + (t.line === 1 ? this.shift.col : 0) };
	}
	private fail(why: string, t: Tok = this.tok): never {
		const p = this.pos(t);
		throw new PizcaError(p.line, p.col, why);
	}
	private is(t: Tok['t'], v?: string) {
		return this.tok.t === t && (v === undefined || this.tok.v === v);
	}
	private word(v: string) {
		return this.is('ident', v);
	}
	private eat(t: Tok['t'], v?: string, why?: string) {
		if (!this.is(t, v)) this.fail(why ?? `expected \`${v ?? t}\`, found ${shown(this.tok)}`);
		return this.toks[this.i++]!;
	}
	private skipNl() {
		while (this.is('nl') || this.is('punct', ';')) this.i++;
	}

	order(): Order {
		this.skipNl();
		this.eat('ident', 'now', `an order starts with \`now\`, found ${shown(this.tok)}`);
		const out: Order = { body: [] };
		while (this.is('label')) {
			const l = this.eat('label');
			const v = this.eat('string', undefined, `\`${l.v}\` is a quoted string`).v as string;
			if (l.v === 'understood') out.understood = v;
			else if (l.v === 'why_not') out.whyNot = v;
			else this.fail(`\`now\` does not take \`${l.v}\``, l);
			if (this.is('punct', ',')) this.i++;
		}
		const brace = this.is('punct', '{');
		if (brace) this.i++;
		else this.eat('ident', 'do', `expected \`do\` or \`{\`, found ${shown(this.tok)}`);
		out.body = this.stmts([brace ? '}' : 'end']);
		this.eat(brace ? 'punct' : 'ident', brace ? '}' : 'end', `missing \`${brace ? '}' : 'end'}\``);
		// As Ruby: its last line, if a value, is what it comes to; a last `if`, each branch's last.
		tail(out.body);
		this.skipNl();
		if (!this.is('eof')) this.fail(`unexpected ${shown(this.tok)} after the end of the order`);
		return out;
	}

	/** One expression and nothing else: what goes in `#{…}`. */
	exprOnly(): Expr {
		const e = this.expr();
		if (!this.is('eof')) this.fail(`unexpected ${shown(this.tok)} inside \`#{…}\``);
		return e;
	}

	private stmts(until: string[]): NowStmt[] {
		const out: NowStmt[] = [];
		for (;;) {
			this.skipNl();
			if (this.is('eof')) this.fail(`missing \`${until[0]}\``);
			if ((this.is('ident') || this.is('punct')) && until.includes(String(this.tok.v))) return out;
			out.push(this.stmt());
			if (
				!this.is('nl') &&
				!this.is('punct', ';') &&
				!this.is('eof') &&
				!((this.is('ident') || this.is('punct')) && until.includes(String(this.tok.v)))
			)
				this.fail(`expected the end of the line, found ${shown(this.tok)}`);
		}
	}

	private stmt(): NowStmt {
		const t = this.tok;
		const at = this.pos(t);
		if (this.word('if')) return this.ifStmt();
		if (this.word('return')) {
			this.i++;
			return { k: 'return', value: this.expr(), at };
		}
		if (this.word('supervised')) {
			this.i++;
			const brace = this.is('punct', '{');
			if (brace) this.i++;
			else this.eat('ident', 'do', 'expected `do` or `{` after `supervised`');
			const body = this.stmts([brace ? '}' : 'end']);
			this.eat(brace ? 'punct' : 'ident', brace ? '}' : 'end', '`supervised` needs its end');
			if (!body.length) this.fail('`supervised` needs something to do inside', t);
			return { k: 'supervised', body, at };
		}
		// `for c in citas do … end`, as Ruby has it: read as `citas.each do |c| … end`.
		if (this.word('for')) {
			this.i++;
			const param = this.name('the loop variable');
			this.eat('ident', 'in', 'expected `in` after the loop variable');
			const of = this.expr();
			if (this.word('do')) this.i++;
			const body = this.stmts(['end']);
			this.eat('ident', 'end', 'missing `end` of the `for`');
			return { k: 'each', of, param, body, at };
		}
		for (const w of ['begin', 'rescue', 'retry', 'on', 'rule'])
			if (this.word(w)) this.fail(`\`${w}\` is not available in an order`, t);
		if (
			this.is('ident') &&
			this.toks[this.i + 1]?.t === 'punct' &&
			this.toks[this.i + 1]?.v === '='
		) {
			const name = this.name('a variable');
			this.i++;
			return { k: 'let', name, value: this.expr(), at };
		}
		// An effect without brackets: `notify "Hecho"`.
		if (this.is('ident') && !WORDS.has(String(t.v)) && this.argStarts(this.toks[this.i + 1])) {
			const name = this.eat('ident').v as string;
			const { args, kw } = this.bareArgs();
			return { k: 'effect', name, args, kw, at };
		}
		const e = this.expr();
		if (this.is('punct', '=')) {
			if (e.k !== 'field')
				this.fail('only a variable or a field (`x.reminder = …`) can be given a value', t);
			this.i++;
			return { k: 'set', target: e, value: this.expr(), at };
		}
		if (e.k === 'method' && e.name === 'each') {
			if (!e.block) this.fail('`each` needs its block: `each do |x| … end` or `each { … }`', t);
			return { k: 'each', of: e.of, param: e.block.param, body: e.block.body, at };
		}
		if (e.k === 'call') return { k: 'effect', name: e.name, args: e.args, kw: e.kw, at };
		// A value alone: only as the order's last line, its answer (the check says so elsewhere).
		return { k: 'expr', e, at };
	}

	/** Whether `t` starts a bracketless argument: a value, not an operator. */
	private argStarts(t: Tok | undefined) {
		return (
			!!t &&
			(t.t === 'string' ||
				t.t === 'number' ||
				t.t === 'symbol' ||
				t.t === 'label' ||
				(t.t === 'punct' && t.v === '[') ||
				(t.t === 'ident' && !['do', 'and', 'or', 'then'].includes(t.v)))
		);
	}

	private name(what: string) {
		const t = this.eat('ident', undefined, `expected ${what}`);
		const v = t.v as string;
		if (WORDS.has(v) || v.endsWith('?')) this.fail(`\`${v}\` cannot name ${what}`, t);
		return v;
	}

	private ifStmt(): NowStmt {
		const at = this.pos();
		this.eat('ident');
		const cond = this.expr();
		if (this.word('then')) this.i++;
		const then = this.stmts(['elsif', 'else', 'end']);
		let other: NowStmt[] = [];
		if (this.word('elsif')) return { k: 'if', cond, then, else: [this.ifStmt()], at };
		if (this.word('else')) {
			this.i++;
			other = this.stmts(['end']);
		}
		this.eat('ident', 'end', 'missing `end` of the `if`');
		return { k: 'if', cond, then, else: other, at };
	}

	/**
	 * `if c then a else b end` as a value (`x = if …`, `return if …`): each branch, its value as
	 * its last line, maybe after names given for it (`c = citas.first`); nothing done inside.
	 */
	private ifExpr(): Expr {
		const at = this.pos();
		this.i++;
		const cond = this.expr();
		if (this.word('then')) this.i++;
		const then = this.branch(['elsif', 'else', 'end']);
		// Its `elsif`: an `if` of its own, which takes the one `end`.
		if (this.word('elsif')) return { k: 'ifx', cond, then, else: this.ifExpr(), at };
		let other: Expr | null = null;
		if (this.word('else')) {
			this.i++;
			other = this.branch(['end']);
		}
		this.eat('ident', 'end', 'missing `end` of the `if`');
		return { k: 'ifx', cond, then, else: other, at };
	}
	private branch(until: string[]): Expr {
		const t = this.tok;
		const list = this.stmts(until);
		const last = list.at(-1);
		if (!last || last.k !== 'expr')
			this.fail('each branch of an `if` that gives a value ends with its value', t);
		const lets = list.slice(0, -1).map((x) => {
			if (x.k !== 'let')
				this.fail(
					'inside an `if` that gives a value, only names and its value: to do something, an `if` on its own line',
					t
				);
			return { name: x.name, value: x.value, at: x.at };
		});
		return lets.length ? { k: 'seq', lets, value: last.e, at: last.at } : last.e;
	}

	private expr(): Expr {
		let a = this.and();
		while (this.word('or') || (this.is('punct', '|') && this.toks[this.i + 1]?.v === '|')) {
			const at = this.pos();
			this.i += this.word('or') ? 1 : 2;
			a = { k: 'bin', op: 'or', a, b: this.and(), at };
		}
		return a;
	}
	private and(): Expr {
		let a = this.not();
		while (this.word('and')) {
			const at = this.pos();
			this.i++;
			a = { k: 'bin', op: 'and', a, b: this.not(), at };
		}
		return a;
	}
	private not(): Expr {
		if (this.word('not')) {
			const at = this.pos();
			this.i++;
			return { k: 'not', a: this.not(), at };
		}
		return this.compare();
	}
	private compare(): Expr {
		const a = this.sum();
		const t = this.tok;
		if (t.t === 'punct' && ['==', '!=', '<', '>', '<=', '>='].includes(t.v)) {
			this.i++;
			return { k: 'bin', op: t.v as BinOp, a, b: this.sum(), at: this.pos(t) };
		}
		return a;
	}
	/** `a + b - c`, before comparing; `*` and `/` before them, as in arithmetic. */
	private sum(): Expr {
		let a = this.product();
		while (this.is('punct', '+') || this.is('punct', '-')) {
			const t = this.eat('punct');
			a = { k: 'bin', op: t.v as BinOp, a, b: this.product(), at: this.pos(t) };
		}
		return a;
	}
	private product(): Expr {
		let a = this.postfix();
		while (this.is('punct', '*') || this.is('punct', '/')) {
			const t = this.eat('punct');
			a = { k: 'bin', op: t.v as BinOp, a, b: this.postfix(), at: this.pos(t) };
		}
		return a;
	}

	private postfix(): Expr {
		let e = this.primary();
		while (this.is('punct', '.')) {
			this.i++;
			const t = this.eat('ident', undefined, 'expected a field or a method after `.`');
			const name = t.v as string;
			const at = this.pos(t);
			const args = this.is('punct', '(') ? this.callArgs().args : null;
			const block =
				this.is('punct', '{') || (this.word('do') && name === 'each')
					? this.block(name)
					: undefined;
			e =
				args || block
					? { k: 'method', of: e, name, args: args ?? [], block, at }
					: { k: 'field', of: e, name, at };
		}
		return e;
	}

	private block(method: string): Block {
		const brace = this.is('punct', '{');
		this.i++;
		let param = 'it';
		if (this.is('punct', '|')) {
			this.i++;
			param = this.name('the block variable');
			this.eat('punct', '|', 'expected `|` after the block variable');
		}
		let body: NowStmt[];
		if (BLOCK_VALUE.has(method)) {
			this.skipNl();
			const at = this.pos();
			body = [{ k: 'expr', e: this.expr(), at }];
			this.skipNl();
		} else body = this.stmts([brace ? '}' : 'end']);
		this.eat(
			brace ? 'punct' : 'ident',
			brace ? '}' : 'end',
			`missing \`${brace ? '}' : 'end'}\` of the block`
		);
		return { param, body };
	}

	private callArgs() {
		this.eat('punct', '(');
		const args: Expr[] = [];
		const kw: Record<string, Expr> = {};
		for (;;) {
			this.skipNl();
			if (this.is('punct', ')')) break;
			if (this.is('label')) {
				const l = this.eat('label').v as string;
				if (l in kw) this.fail(`\`${l}\` given twice`);
				kw[l] = this.expr();
			} else {
				if (Object.keys(kw).length)
					this.fail('a value without its name goes before the named ones');
				args.push(this.expr());
			}
			this.skipNl();
			if (!this.is('punct', ',')) break;
			this.i++;
		}
		this.eat('punct', ')', `expected \`)\`, found ${shown(this.tok)}`);
		return { args, kw };
	}

	/** Without brackets, until the end of the line. */
	private bareArgs() {
		const args: Expr[] = [];
		const kw: Record<string, Expr> = {};
		while (!this.is('nl') && !this.is('eof') && !this.is('punct', ';') && !this.is('punct', '}')) {
			if (this.is('label')) kw[this.eat('label').v as string] = this.expr();
			else args.push(this.expr());
			if (!this.is('punct', ',')) break;
			this.i++;
		}
		return { args, kw };
	}

	private primary(): Expr {
		const t = this.tok;
		const at = this.pos(t);
		if (t.t === 'number') {
			this.i++;
			return { k: 'lit', v: t.v, at };
		}
		if (t.t === 'symbol') {
			this.i++;
			return { k: 'lit', v: t.v, sym: true, at };
		}
		if (t.t === 'string') {
			this.i++;
			return t.dq && t.v.includes('#{') ? this.interpolated(t.v, at) : { k: 'lit', v: t.v, at };
		}
		if (this.is('punct', '[')) {
			this.i++;
			const items: Expr[] = [];
			while (!this.is('punct', ']')) {
				items.push(this.expr());
				if (!this.is('punct', ',')) break;
				this.i++;
			}
			this.eat('punct', ']', 'missing `]`');
			return { k: 'list', items, at };
		}
		if (this.is('punct', '(')) {
			this.i++;
			const e = this.expr();
			this.eat('punct', ')', 'missing `)`');
			return e;
		}
		if (t.t === 'ident' && t.v === 'if') return this.ifExpr();
		if (t.t === 'ident') {
			if (t.v === 'true' || t.v === 'false') {
				this.i++;
				return { k: 'lit', v: t.v === 'true', at };
			}
			if (t.v === 'nil') {
				this.i++;
				return { k: 'lit', v: null, at };
			}
			if (WORDS.has(t.v) && t.v !== 'ask' && t.v !== 'it' && t.v !== 'today')
				this.fail(`unexpected \`${t.v}\``);
			this.i++;
			if (this.is('punct', '(')) return { k: 'call', name: t.v, ...this.callArgs(), at };
			return { k: 'var', name: t.v, at };
		}
		this.fail(`expected a value, found ${shown(t)}`);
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
			parts.push(new NowParser(lex(inner), { line: at.line - 1, col: at.col }).exprOnly());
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
	return new NowParser(lex(text)).order();
}

// ——— Checked against the manifest ———

/** A value's type: a field's, a record, a list of something, or what nil is. */
export type Type =
	FieldType | { k: 'record'; name: string } | { k: 'list'; of: Type } | { k: 'nil' };
type Typed = { t: Type; nullable: boolean };

const typeName = (t: Type): string =>
	t.k === 'record'
		? `${an(t.name)}`
		: t.k === 'list'
			? `a list of ${typeName(t.of).replace(/^an? /, '')}s`
			: t.k === 'nil'
				? 'nil'
				: typeSaid(t);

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
	const dated = (a: Type, b: Type) => a.k === 'text' && (b.k === 'day' || b.k === 'time');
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
		if ((want.k === 'day' || want.k === 'time') && v.t.k === 'text') return;
		if (want.k === 'texts' && v.t.k === 'list' && v.t.of.k === 'text') return;
		if (want.k === 'list' && v.t.k === 'list' && same(want.of, v.t.of)) return;
		if (want.k !== v.t.k || want.k === 'record' || want.k === 'list')
			fail(at, `${what} is ${typeName(want as Type)}, not ${typeName(v.t)}`);
	};

	const expr = (e: Expr, inBlock: boolean): Typed => {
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
				for (const p of e.parts) if (typeof p !== 'string') expr(p, inBlock);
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
				if (of.t.k === 'list' || of.t.k === 'texts') return listMethod(e, of, inBlock);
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
				if (of.t.k === 'list' || of.t.k === 'texts') return listMethod(e, of, inBlock);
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
			case 'bin': {
				const a = expr(e.a, inBlock);
				const b = expr(e.b, inBlock);
				if (['+', '-', '*', '/'].includes(e.op)) return arithmetic(e, a, b);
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
			define(e.block!.param, item, e.at);
			return expr(body.e, true);
		});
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
		if (e.op === '+' && x === 'text' && y === 'text') return { t: { k: 'text' }, nullable };
		if (x === 'day' && y === 'number' && (e.op === '+' || e.op === '-'))
			return { t: { k: 'day' }, nullable };
		if (x === 'day' && y === 'day' && e.op === '-') return { t: { k: 'number' }, nullable };
		fail(
			e.at,
			e.op === '+' && (x === 'text' || y === 'text')
				? `\`${e.op}\` with texts: put them together inside one text, "#{a} #{b}"`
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
				else if (args.length) fail(e.at, '`count` takes a block: `count { |x| … }`');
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
				return of;
			case 'empty?':
			case 'any?':
				if (e.name === 'any?' && e.k === 'method' && e.block) {
					fits(blockValue(e, item), { k: 'bool' }, true, e.at, '`any?`’s block');
				}
				return { t: { k: 'bool' }, nullable: false };
			case 'join':
				// As Ruby's: each one as text (a symbol, a number, a day…); a record or a list, not.
				if (item.t.k === 'record' || item.t.k === 'list' || item.t.k === 'texts')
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
					if (of.t.k !== 'list' && of.t.k !== 'texts')
						fail(s.of.at, `\`each\` goes over a list, not ${typeName(of.t)}`);
					scoped(() => {
						define(
							s.param,
							{
								t: of.t.k === 'texts' ? { k: 'text' } : (of.t as { of: Type }).of,
								nullable: false
							},
							s.at
						);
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
				case 'return': {
					if (!tail || s !== list.at(-1))
						fail(
							s.at,
							'`return` goes once, as the last line of the order (or of a branch of its last `if`)'
						);
					const v = expr(s.value, false);
					// An answer: a text, a number, yes or no, a day…; not a whole record.
					if (v.t.k === 'record' || v.t.k === 'list' || v.t.k === 'nil')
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
