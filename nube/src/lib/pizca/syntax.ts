import type { FailedMatchResult, IterationNode, Node, NonterminalNode } from 'ohm-js';
import grammar from './pizca.ohm-bundle.js';
import { PizcaError, where, type Pos } from './error.ts';

/**
 * Pizca read by its grammar (#711, pizca.ohm) into its syntax tree: what is written, as written,
 * with the offset where each piece starts. Nothing here knows the names of triggers, actions or a
 * host's collections: a rule's tree is checked by checkRule (parse.ts), an order's by readOrder
 * and checkOrder (now.ts). A text that is not Pizca is a `PizcaError` saying where and what.
 */

export type BinOp =
	'==' | '!=' | '<' | '>' | '<=' | '>=' | 'and' | 'or' | '+' | '-' | '*' | '/' | '%';

/** An argument: `key: value` (`at`, its key) or a value alone (`at`, the value). */
export interface SArg {
	key: string | null;
	value: SExpr;
	/** `&:title` (#744): Ruby's block of that field; `value` is the symbol. */
	pass?: true;
	at: number;
}

export interface SBlock {
	param: string | null;
	/** `|k, v|` (#744): a hash's pair, its two parts. */
	param2: string | null;
	body: SStmt[];
	at: number;
}

export interface SSaid {
	label: string;
	text: string;
	at: number;
}

export type SExpr =
	| { k: 'lit'; v: string | number | boolean | null; sym?: true; dq?: true; at: number }
	| { k: 'list'; items: SExpr[]; at: number }
	| { k: 'hash'; pairs: { key: string; value: SExpr; at: number }[]; at: number }
	| { k: 'var'; name: string; at: number }
	/** `at`: the name, after the dot. */
	/** `safe`: after `&.` (#743), nil gives nil. */
	| { k: 'field'; of: SExpr; name: string; safe?: true; at: number }
	| {
			k: 'method';
			of: SExpr;
			name: string;
			args: SArg[] | null;
			block?: SBlock;
			safe?: true;
			at: number;
	  }
	/** `x[k]` (#744): a hash's value by its key, a list's item by its place; `at`, the `[`. */
	| { k: 'index'; of: SExpr; key: SExpr; at: number }
	/** `bare`: without brackets, to the end of the line (`notify "x"`, `music_home`). */
	| { k: 'call'; name: string; args: SArg[]; bare: boolean; at: number }
	/** `at`: the operator. */
	| { k: 'bin'; op: BinOp; a: SExpr; b: SExpr; at: number }
	| { k: 'not'; a: SExpr; at: number }
	| SIf;

export interface SIf {
	k: 'if';
	cond: SExpr;
	said: SSaid | null;
	then: SStmt[];
	/** An `elsif`, an `if` of its own here. */
	else: SStmt[];
	hasElse: boolean;
	/** Its `else` is an `elsif`: the `if` there is the rest of this one. */
	elsif: boolean;
	elseSaid: SSaid | null;
	at: number;
}

export type SStmt =
	| { k: 'on'; call: SExpr & { k: 'call' }; at: number }
	| SIf
	| {
			k: 'begin';
			said: SSaid | null;
			body: SStmt[];
			rescue: { args: SArg[]; body: SStmt[]; at: number } | null;
			at: number;
	  }
	| { k: 'retry'; args: SArg[]; at: number }
	| { k: 'supervised'; body: SStmt[]; at: number }
	| { k: 'for'; param: string; paramAt: number; of: SExpr; body: SStmt[]; at: number }
	| { k: 'return'; value: SExpr; at: number }
	| { k: 'assign'; target: SExpr; value: SExpr; at: number }
	| { k: 'expr'; e: SExpr; at: number };

export interface SRule {
	head: SArg[];
	body: SStmt[];
}
export interface SOrder {
	keys: SSaid[];
	body: SStmt[];
}

/** At most this long: a rule is a few lines. */
const MAX_TEXT = 20_000;

/** A quoted string's text: its escapes read, each `#{…}` kept as written. */
function unquote(src: string) {
	const q = src[0]!;
	let s = '';
	for (let i = 1; i < src.length - 1; i++) {
		if (q === '"' && src[i] === '#' && src[i + 1] === '{') {
			let depth = 0;
			let quote: string | null = null;
			const from = i;
			for (; i < src.length - 1; i++) {
				const x = src[i]!;
				if (quote) {
					if (x === quote) quote = null;
				} else if (x === '"' || x === "'") quote = x;
				else if (x === '{') depth++;
				else if (x === '}' && --depth === 0) break;
			}
			s += src.slice(from, i + 1);
		} else if (src[i] === '\\') {
			const e = src[++i]!;
			s += e === 'n' ? '\n' : e;
		} else s += src[i];
	}
	return s;
}

const at = (n: Node) => n.source.startIdx;
const opt = (n: Node): Node | null => (n as IterationNode).children[0] ?? null;
const listed = (n: Node) => n.asIteration().children as NonterminalNode[];
/** A `str` node's text. */
const text = (n: Node) => (n.syn() as { v: string }).v;

const semantics = grammar.createSemantics().addOperation<unknown>('syn', {
	RuleKeys(list, _comma) {
		const l = opt(list);
		return l ? listed(l).map((a) => a.syn()) : [];
	},
	Rule(_a, _rule, args, block, _b) {
		return { head: args.syn(), body: block.syn() } satisfies SRule;
	},
	Order(_a, _now, keys, block, _b) {
		return { keys: keys.children.map((k) => k.syn()), body: block.syn() } satisfies SOrder;
	},
	NowKey(label, s, _comma) {
		return { label: label.syn(), text: text(s), at: at(label) } satisfies SSaid;
	},
	Block_do(_do, body, _end) {
		return body.syn();
	},
	Block_brace(_o, body, _c) {
		return body.syn();
	},
	Body(_a, list, _b) {
		return listed(list).map((s) => s.syn());
	},

	On(_on, call) {
		const c = call.syn() as SExpr | SStmt;
		return { k: 'on', call: (c.k === 'expr' ? c.e : c) as SExpr & { k: 'call' }, at: at(this) };
	},
	Modified(stmt, kw, cond) {
		const c = cond.syn() as SExpr;
		return {
			k: 'if',
			cond: kw.sourceString === 'unless' ? { k: 'not', a: c, at: at(kw) } : c,
			said: null,
			then: [stmt.syn() as SStmt],
			else: [],
			hasElse: false,
			elsif: false,
			elseSaid: null,
			at: at(kw)
		} satisfies SIf;
	},
	Unless(_unless, cond, _then, body, _else, other, _end) {
		const o = other.children[0];
		return {
			k: 'if',
			cond: { k: 'not', a: cond.syn() as SExpr, at: at(cond) },
			said: null,
			then: body.syn() as SStmt[],
			else: o ? (o.syn() as SStmt[]) : [],
			hasElse: !!o,
			elsif: false,
			elseSaid: null,
			at: at(this)
		} satisfies SIf;
	},
	If(_if, rest) {
		return { ...(rest.syn() as Omit<SIf, 'k' | 'at'>), k: 'if', at: at(this) } satisfies SIf;
	},
	IfRest_brace(cond, said, _o, body, _c, tail) {
		const t = opt(tail)?.syn() as Partial<SIf> | undefined;
		return {
			cond: cond.syn(),
			said: opt(said)?.syn() ?? null,
			then: body.syn(),
			else: t?.else ?? [],
			hasElse: t?.hasElse ?? false,
			elsif: t?.elsif ?? false,
			elseSaid: t?.elseSaid ?? null
		};
	},
	IfRest_end(cond, said, _then, body, tail) {
		const t = tail.syn() as Partial<SIf>;
		return {
			cond: cond.syn(),
			said: opt(said)?.syn() ?? null,
			then: body.syn(),
			else: t.else ?? [],
			hasElse: t.hasElse ?? false,
			elsif: t.elsif ?? false,
			elseSaid: t.elseSaid ?? null
		};
	},
	BraceTail_elsif(elsif, rest) {
		return {
			else: [{ ...(rest.syn() as SIf), k: 'if', at: at(elsif) }],
			hasElse: true,
			elsif: true
		};
	},
	BraceTail_else(_else, said, _o, body, _c) {
		return { else: body.syn(), hasElse: true, elseSaid: opt(said)?.syn() ?? null };
	},
	EndTail_elsif(elsif, rest) {
		return {
			else: [{ ...(rest.syn() as SIf), k: 'if', at: at(elsif) }],
			hasElse: true,
			elsif: true
		};
	},
	EndTail_end(other, _end) {
		return opt(other)?.syn() ?? {};
	},
	Else(_else, said, body) {
		return { else: body.syn(), hasElse: true, elseSaid: opt(said)?.syn() ?? null };
	},
	Said(_comma, label, s) {
		return { label: label.syn(), text: text(s), at: at(label) } satisfies SSaid;
	},
	Begin(_begin, said, body, rescue, _end) {
		return {
			k: 'begin',
			said: opt(said)?.syn() ?? null,
			body: body.syn(),
			rescue: opt(rescue)?.syn() ?? null,
			at: at(this)
		};
	},
	BeginSaid(label, s) {
		return { label: label.syn(), text: text(s), at: at(label) } satisfies SSaid;
	},
	Rescue(_rescue, args, body) {
		return { args: args.syn(), body: body.syn(), at: at(this) };
	},
	Retry(_retry, args) {
		return { k: 'retry', args: args.syn(), at: at(this) };
	},
	Supervised(_s, block) {
		return { k: 'supervised', body: block.syn(), at: at(this) };
	},
	For(_for, param, _in, of, _do, body, _end) {
		return {
			k: 'for',
			param: param.sourceString,
			paramAt: at(param),
			of: of.syn(),
			body: body.syn(),
			at: at(this)
		};
	},
	Return(_return, value) {
		return { k: 'return', value: value.syn(), at: at(this) };
	},
	Assign(target, _eq, value) {
		const v = value.syn() as SExpr | SStmt;
		return {
			k: 'assign',
			target: target.syn(),
			value: v.k === 'expr' ? v.e : v,
			at: at(this)
		};
	},
	Command(name, args) {
		const call: SExpr = {
			k: 'call',
			name: name.sourceString,
			args: args.syn(),
			bare: true,
			at: at(name)
		};
		return { k: 'expr', e: call, at: at(this) };
	},
	BareCall(name, list, _comma) {
		const call: SExpr = {
			k: 'call',
			name: name.sourceString,
			args: listed(list).map((a) => a.syn()),
			bare: true,
			at: at(name)
		};
		return { k: 'expr', e: call, at: at(this) };
	},
	ExprStmt(e) {
		return { k: 'expr', e: e.syn(), at: at(this) };
	},
	BareArgs(list, _comma) {
		const l = opt(list);
		return l ? listed(l).map((a) => a.syn()) : [];
	},
	BareArg_key(label, value) {
		return { key: label.syn(), value: value.syn(), at: at(label) } satisfies SArg;
	},
	BareArg_value(value) {
		return { key: null, value: value.syn(), at: at(this) } satisfies SArg;
	},

	Expr(cond, _q, yes, _c, no) {
		const y = yes.children[0];
		if (!y) return cond.syn();
		const value = (n: Node): SStmt => ({ k: 'expr', e: n.syn() as SExpr, at: at(n) });
		return {
			k: 'if',
			cond: cond.syn() as SExpr,
			said: null,
			then: [value(y)],
			else: [value(no.children[0]!)],
			hasElse: true,
			elsif: false,
			elseSaid: null,
			at: at(this)
		} satisfies SIf;
	},
	Or(first, ops, rest) {
		return chain(first, ops, rest, () => 'or');
	},
	And(first, ops, rest) {
		return chain(first, ops, rest, () => 'and');
	},
	Not_not(_not, a) {
		return { k: 'not', a: a.syn(), at: at(this) };
	},
	Compare(a, op, b) {
		const o = opt(op);
		if (!o) return a.syn();
		return {
			k: 'bin',
			op: o.sourceString as BinOp,
			a: a.syn(),
			b: opt(b)!.syn(),
			at: at(o)
		};
	},
	Sum(first, ops, rest) {
		return chain(first, ops, rest, (o) => o as BinOp);
	},
	Product(first, ops, rest) {
		return chain(first, ops, rest, (o) => o as BinOp);
	},
	Unary_neg(minus, e) {
		const one: SExpr = { k: 'lit', v: -1, at: at(minus) };
		return { k: 'bin', op: '*', a: one, b: e.syn(), at: at(minus) };
	},
	Postfix(primary, ops) {
		let e = primary.syn() as SExpr;
		for (const op of ops.children) e = (op.syn() as (of: SExpr) => SExpr)(e);
		return e;
	},
	PostOp_each(_dot, each, args, block) {
		return (of: SExpr): SExpr => ({
			k: 'method',
			of,
			name: 'each',
			...passed(opt(args)?.syn() as SArg[] | undefined, block.syn() as SBlock),
			at: at(each)
		});
	},
	PostOp_dot(_dot, name, args, block) {
		const a = opt(args);
		const b = opt(block);
		return (of: SExpr): SExpr =>
			a || b
				? {
						k: 'method',
						of,
						name: name.sourceString,
						...passed(a?.syn() as SArg[] | undefined, b?.syn() as SBlock | undefined),
						at: at(name)
					}
				: { k: 'field', of, name: name.sourceString, at: at(name) };
	},
	PostOp_safe(_dot, name, args, block) {
		const a = opt(args);
		const b = opt(block);
		return (of: SExpr): SExpr =>
			a || b
				? {
						k: 'method',
						of,
						name: name.sourceString,
						...passed(a?.syn() as SArg[] | undefined, b?.syn() as SBlock | undefined),
						safe: true,
						at: at(name)
					}
				: { k: 'field', of, name: name.sourceString, safe: true, at: at(name) };
	},
	PostOp_index(open, _a, key, _b, _close) {
		return (of: SExpr): SExpr => ({ k: 'index', of, key: key.syn() as SExpr, at: at(open) });
	},
	BraceBlock(_o, param, body, _c) {
		const [p, p2] = (opt(param)?.syn() as [string, string | null] | undefined) ?? [null, null];
		return { param: p, param2: p2, body: body.syn(), at: at(this) } satisfies SBlock;
	},
	DoBlock(_do, param, body, _end) {
		const [p, p2] = (opt(param)?.syn() as [string, string | null] | undefined) ?? [null, null];
		return { param: p, param2: p2, body: body.syn(), at: at(this) } satisfies SBlock;
	},
	BlockParam(_a, name, _comma, second, _b) {
		return [name.sourceString, opt(second)?.sourceString ?? null];
	},
	Primary_paren(_o, e, _c) {
		return e.syn();
	},
	Call(name, args) {
		return { k: 'call', name: name.sourceString, args: args.syn(), bare: false, at: at(this) };
	},
	CallArgs(_o, _a, list, _b, _comma, _c, _close) {
		return listed(list).map((a) => a.syn());
	},
	Arg_key(label, _nl, value) {
		return { key: label.syn(), value: value.syn(), at: at(label) } satisfies SArg;
	},
	Arg_pass(_amp, sym) {
		return { key: null, value: sym.syn(), pass: true, at: at(this) } satisfies SArg;
	},
	Arg_value(value) {
		return { key: null, value: value.syn(), at: at(this) } satisfies SArg;
	},
	List(_o, _a, list, _b, _comma, _c, _close) {
		return { k: 'list', items: listed(list).map((e) => e.syn()), at: at(this) };
	},
	Hash(_o, _a, list, _b, _comma, _c, _close) {
		return { k: 'hash', pairs: listed(list).map((p) => p.syn()), at: at(this) };
	},
	Pair(label, _nl, value) {
		return { key: label.syn(), value: value.syn(), at: at(label) };
	},

	ident(_name) {
		return { k: 'var', name: this.sourceString, at: at(this) };
	},
	label(_name, _colon) {
		return this.sourceString.slice(0, -1);
	},
	symbol(_colon, _first, _rest) {
		return { k: 'lit', v: this.sourceString.slice(1), sym: true, at: at(this) };
	},
	number(_minus, _int, _dot, _frac) {
		return { k: 'lit', v: Number(this.sourceString), at: at(this) };
	},
	str(_s) {
		const src = this.sourceString;
		return {
			k: 'lit',
			v: unquote(src),
			...(src[0] === '"' ? { dq: true as const } : {}),
			at: at(this)
		};
	},
	true_(_w) {
		return { k: 'lit', v: true, at: at(this) };
	},
	false_(_w) {
		return { k: 'lit', v: false, at: at(this) };
	},
	nil_(_w) {
		return { k: 'lit', v: null, at: at(this) };
	},
	dateToday(_date, which) {
		const today: SExpr = { k: 'var', name: 'today', at: at(this) };
		const day = which.sourceString;
		return day === 'today' ? today : { k: 'field', of: today, name: day, at: at(this) };
	},
	timeNow(_w) {
		return { k: 'var', name: 'Time.now', at: at(this) };
	}
});

/**
 * A method's arguments and block: `map(&:title)` alone (#744) is Ruby's `map { |it| it.title }`,
 * its block; anywhere else the `&:` stays on its argument, for the check to say so.
 */
function passed(
	args: SArg[] | undefined,
	block: SBlock | undefined
): { args: SArg[] | null; block?: SBlock } {
	const only = args?.length === 1 && !block ? args[0]! : null;
	if (only?.pass && only.value.k === 'lit') {
		const it: SExpr = { k: 'var', name: 'it', at: only.at };
		const field: SExpr = { k: 'field', of: it, name: String(only.value.v), at: only.value.at };
		return {
			args: null,
			block: {
				param: null,
				param2: null,
				body: [{ k: 'expr' as const, e: field, at: only.at }],
				at: only.at
			}
		};
	}
	return { args: args ?? null, ...(block ? { block } : {}) };
}

/** `a op b op c`, from the left; `at`, each operator. */
function chain(first: Node, ops: Node, rest: Node, op: (o: string) => BinOp): SExpr {
	let e = first.syn() as SExpr;
	ops.children.forEach((o, i) => {
		const word = o.sourceString === '||' ? 'or' : o.sourceString;
		e = { k: 'bin', op: op(word), a: e, b: rest.children[i]!.syn(), at: at(o) };
	});
	return e;
}

type Start = 'Rule' | 'Order' | 'Steps' | 'ExprOnly';

/** The token at `i`, as a message names it: `notify`, `,`, the end of the line, the end. */
function found(text: string, i: number) {
	const rest = text.slice(i);
	if (!rest.trim()) return 'the end';
	if (rest[0] === '\n') return 'the end of the line';
	const m =
		/^[a-z_][a-z0-9_]*\??/.exec(rest) ??
		/^:([a-z_][a-z0-9_]*)/.exec(rest) ??
		/^-?[0-9]+(\.[0-9]+)?/.exec(rest) ??
		/^"((?:\\.|[^"\\\n])*)"/.exec(rest) ??
		/^'((?:\\.|[^'\\\n])*)'/.exec(rest) ??
		/^(==|!=|<=|>=|\|\|)/.exec(rest) ??
		/^./.exec(rest)!;
	return `\`${m[1] ?? m[0]}\``;
}

const ALLOWED = /[a-z0-9_ \t\r\n"'#:()[\]{},=!<>;.|&+\-*/?]/;

/** Why `m` failed, as the hand-written reader said it: what to write, where. */
/**
 * What was expected where it failed, each on its own: what `getExpectedText()` joins into a
 * sentence, before it is joined (ohm-js has it, its types do not).
 */
type WithFailures = FailedMatchResult & { getRightmostFailures(): { getText(): string }[] };

function failure(text: string, m: FailedMatchResult, start: Start, pos: (i: number) => Pos): never {
	let i = m.getRightmostFailurePosition();
	// What a «not» stood for (`~goesOn`) is no thing to write.
	const expected = new Set(
		(m as WithFailures)
			.getRightmostFailures()
			.filter((f) => !f.getText().startsWith('not '))
			.map((f) => f.getText())
	);
	const fail: (why: string, at?: number) => never = (why, at = i) => {
		const p = pos(at);
		throw new PizcaError(p.line, p.col, why);
	};
	const c = text[i];
	if (
		c !== undefined &&
		!ALLOWED.test(c) &&
		!/^(Date\.(today|tomorrow|yesterday)|Time\.(now|current))/.test(text.slice(i))
	)
		fail(`unexpected character \`${c}\``);
	if (c === '"' || c === "'") {
		const closed = new RegExp(`^${c}(?:\\\\.|[^${c}\\\\\\n])*${c}`).test(text.slice(i));
		if (!closed) fail('unterminated string');
	}
	if (expected.has('rule')) fail(`a rule starts with \`rule\`, found ${found(text, i)}`);
	if (expected.has('now')) fail(`an order starts with \`now\`, found ${found(text, i)}`);
	if (expected.has('end of input')) {
		const what = { Rule: ' after the end of the rule', Order: ' after the end of the order' };
		fail(
			start === 'ExprOnly'
				? `unexpected ${found(text, i)} inside \`#{…}\``
				: `unexpected ${found(text, i)}${start === 'Steps' ? '' : what[start]}`
		);
	}
	// At the end, what closes what is open.
	if (
		!text
			.slice(i)
			.replace(/#[^\n]*/g, '')
			.trim()
	) {
		i = text.length;
		for (const close of [')', ']', '}', 'end'])
			if (expected.has(close)) fail(`missing \`${close}\``);
	}
	// Inside a word (`docitas`, `nowdo`): the word is what is wrong.
	if (!expected.size && /[a-z0-9_]/.test(text[i - 1] ?? '') && /[a-z0-9_]/.test(c ?? ''))
		while (i > 0 && /[a-z0-9_]/.test(text[i - 1]!)) i--;
	const word = found(text, i);
	if (expected.has('do') && expected.has('{') && !expected.has('\n'))
		fail(`expected \`do\` or \`{\`, found ${word}`);
	if (expected.has(')') && expected.has(',')) fail(`expected \`,\` or \`)\`, found ${word}`);
	if (expected.has(']') && expected.has(',')) fail(`expected \`,\` or \`]\`, found ${word}`);
	if (expected.has('}') && word === '`end`') fail('expected `}`, found `end`');
	if (expected.has('end') && word === '`}`') fail('expected `end`, found `}`');
	// After `key:`, `,`, `(`, an operator…: a value goes there.
	const before = text.slice(0, i).trimEnd().at(-1) ?? '';
	if (expected.has('a number') && (':,([=<>+-*/'.includes(before) || '=.),}]|'.includes(c ?? ' ')))
		fail(`expected a value, found ${word}`);
	if (expected.has('\n')) fail(`expected the end of the line, found ${word}`);
	fail(`unexpected ${word}`);
}

function read<T>(text: string, start: Start, shift?: Pos): { tree: T; pos: (i: number) => Pos } {
	const pos = where(text, shift);
	if (text.length > MAX_TEXT) {
		const p = pos(0);
		throw new PizcaError(p.line, p.col, 'the text is too long');
	}
	const m = grammar.match(text, start);
	if (m.failed()) failure(text, m, start, pos);
	return { tree: semantics(m).syn() as T, pos };
}

export const readRuleSyntax = (text: string) => read<SRule>(text, 'Rule');
export const readOrderSyntax = (text: string) => read<SOrder>(text, 'Order');
export const readStepsSyntax = (text: string) => read<SStmt[]>(text, 'Steps');
export const readExprSyntax = (text: string, shift: Pos) => read<SExpr>(text, 'ExprOnly', shift);
