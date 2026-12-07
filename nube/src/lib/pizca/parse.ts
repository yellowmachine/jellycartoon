import type {
	Condition,
	RuleAct,
	RuleError,
	RuleNode,
	RuleSpec,
	RuleTry,
	Trigger
} from '#lib/rules.ts';
import { MAX_RETRY, MAX_RETRY_WAIT_S, RULE_ERRORS } from '#lib/rules.ts';
import {
	ACT_FIELD,
	ACTION_NAMES,
	ASK_RETURNS,
	CONDITION_FIELD,
	CONDITION_NAMES,
	KEYWORDS,
	TRIGGER_KEY_NAMES,
	TRIGGER_NAMES,
	snake,
	valueIn,
	wordsOut,
	NOTICE_DEFAULT,
	NOTICE_KEYS,
	TRIGGER_DEFAULT,
	TRIGGER_KEYS,
	camel,
	type KeyType
} from './shape.ts';
import type { Stmt } from './print.ts';

/**
 * Pizca read (#711): the text of a rule, as the AI writes it, into its tree (#710). Only what Pizca
 * has: one `on`, `if`/`elsif`/`else` (with `do … end`-like `end`, or braces), the known conditions
 * and actions, and `x = ask(…)`; each with the keys it may have, of their kind. Anything else is a
 * `PizcaError` saying where and what, to be told to the AI so it writes it again.
 */

export class PizcaError extends Error {
	constructor(
		readonly line: number,
		readonly col: number,
		readonly why: string
	) {
		super(`line ${line}, column ${col}: ${why}`);
	}
}

export type Tok =
	| { t: 'ident' | 'label' | 'symbol'; v: string; line: number; col: number }
	/** `dq`, between double quotes: where `#{…}` puts a value in (#711, phase 5). */
	| { t: 'string'; v: string; line: number; col: number; dq?: boolean }
	| { t: 'number'; v: number; line: number; col: number }
	| { t: 'punct'; v: string; line: number; col: number }
	| { t: 'nl' | 'eof'; v: ''; line: number; col: number };

/** At most this long: a rule is a few lines. */
const MAX_TEXT = 20_000;

export function lex(text: string): Tok[] {
	if (text.length > MAX_TEXT) throw new PizcaError(1, 1, 'the text is too long');
	const out: Tok[] = [];
	let i = 0;
	let line = 1;
	let start = 0;
	const at = () => ({ line, col: i - start + 1 });
	// `x-1` is a subtraction; `-1` after an operator or a bracket, a number.
	const afterValue = () => {
		const t = out.at(-1);
		return (
			!!t &&
			(t.t === 'number' ||
				t.t === 'string' ||
				(t.t === 'ident' &&
					!['and', 'or', 'not', 'then', 'return', 'if', 'elsif', 'else', 'do'].includes(t.v)) ||
				(t.t === 'punct' && (t.v === ')' || t.v === ']')))
		);
	};
	while (i < text.length) {
		const c = text[i]!;
		if (c === '\n') {
			out.push({ t: 'nl', v: '', ...at() });
			i++;
			line++;
			start = i;
		} else if (c === ' ' || c === '\t' || c === '\r') i++;
		else if (c === '#') while (i < text.length && text[i] !== '\n') i++;
		else if (c === '"' || c === "'") {
			const pos = at();
			let s = '';
			i++;
			while (i < text.length && text[i] !== c) {
				if (text[i] === '\n') throw new PizcaError(pos.line, pos.col, 'unterminated string');
				// `#{…}` (#711, phase 5), kept as written: it may hold quotes of its own.
				if (c === '"' && text[i] === '#' && text[i + 1] === '{') {
					let depth = 0;
					let quote: string | null = null;
					const from = i;
					for (; i < text.length && text[i] !== '\n'; i++) {
						const x = text[i]!;
						if (quote) {
							if (x === quote) quote = null;
						} else if (x === '"' || x === "'") quote = x;
						else if (x === '{') depth++;
						else if (x === '}' && --depth === 0) break;
					}
					if (depth) throw new PizcaError(pos.line, pos.col, 'missing `}` of `#{…}`');
					s += text.slice(from, ++i);
					continue;
				}
				if (text[i] === '\\') {
					const e = text[++i];
					s += e === 'n' ? '\n' : (e ?? '');
				} else s += text[i];
				i++;
			}
			if (i >= text.length) throw new PizcaError(pos.line, pos.col, 'unterminated string');
			i++;
			out.push({ t: 'string', v: s, ...pos, ...(c === '"' ? { dq: true } : {}) });
		} else if (/[0-9]/.test(c) || (c === '-' && /[0-9]/.test(text[i + 1] ?? '') && !afterValue())) {
			const pos = at();
			const m = /^-?[0-9]+(\.[0-9]+)?/.exec(text.slice(i))!;
			i += m[0].length;
			out.push({ t: 'number', v: Number(m[0]), ...pos });
		} else if (/^Date\.today(?![a-z0-9_?])/.test(text.slice(i, i + 11))) {
			// Ruby's `Date.today`: the same as `today` (the only capital Pizca reads).
			out.push({ t: 'ident', v: 'today', ...at() });
			i += 10;
		} else if (/[a-z_]/.test(c)) {
			const pos = at();
			// `empty?`, as Ruby names what asks yes or no.
			const m = /^[a-z_][a-z0-9_]*\??/.exec(text.slice(i))!;
			i += m[0].length;
			// `key:` (not `key ::x`): a label.
			if (text[i] === ':' && text[i + 1] !== ':') {
				i++;
				out.push({ t: 'label', v: m[0], ...pos });
			} else out.push({ t: 'ident', v: m[0], ...pos });
		} else if (c === ':' && /[a-z_]/.test(text[i + 1] ?? '')) {
			const pos = at();
			const m = /^[a-z_][a-z0-9_]*/.exec(text.slice(i + 1))!;
			i += m[0].length + 1;
			out.push({ t: 'symbol', v: m[0], ...pos });
		} else if ('=!<>'.includes(c) && text[i + 1] === '=') {
			out.push({ t: 'punct', v: `${c}=`, ...at() });
			i += 2;
		} else if ('()[]{},=<>;.|+-*/'.includes(c)) {
			out.push({ t: 'punct', v: c, ...at() });
			i++;
		} else {
			const pos = at();
			throw new PizcaError(pos.line, pos.col, `unexpected character \`${c}\``);
		}
	}
	out.push({ t: 'eof', v: '', ...at() });
	return out;
}

type Value = string | number | boolean | null | Value[] | { [k: string]: Value };
type Args = {
	pos: { v: Value; tok: Tok; symbol: boolean }[];
	kw: Map<string, { v: Value; tok: Tok }>;
};

const said = (t: Tok) =>
	t.t === 'eof' ? 'the end' : t.t === 'nl' ? 'the end of the line' : `\`${String(t.v)}\``;

/** Whether `v` is of `type`, with its words from its list. */
function fits(v: Value, type: KeyType): boolean {
	const kind =
		v === null
			? 'nil'
			: Array.isArray(v)
				? 'strings'
				: typeof v === 'object'
					? 'hash'
					: (typeof v as 'string' | 'number' | 'boolean');
	if (!type.types.includes(kind)) return false;
	if (kind === 'strings' && !(v as Value[]).every((x) => typeof x === 'string')) return false;
	if (type.oneOf && kind === 'string' && !type.oneOf.includes(v as string)) return false;
	if (type.oneOf && kind === 'strings' && !(v as string[]).every((x) => type.oneOf!.includes(x)))
		return false;
	return true;
}

/**
 * A rule read: its spec (its tree, `when`, `once`) and, as the AI wrote them, the sentence it
 * understood; or only why it is not possible.
 */
export type Read =
	| (Omit<RuleSpec, 'nodes'> & { nodes: RuleNode[]; understood?: string; whyNot?: undefined })
	| { whyNot: string; understood?: string };

class Parser {
	private i = 0;
	/** The answers asked so far, by name: a condition after looks at one asked before. */
	private asked = new Set<string>();
	private when: Trigger | null = null;
	/** Reading what an `expand` wrote (#711): only what does or looks, nothing that asks again. */
	private expanded = false;

	constructor(private toks: Tok[]) {}

	private get tok() {
		return this.toks[this.i]!;
	}
	private fail(why: string, t: Tok = this.tok): never {
		throw new PizcaError(t.line, t.col, why);
	}
	private is(t: Tok['t'], v?: string) {
		return this.tok.t === t && (v === undefined || this.tok.v === v);
	}
	private word(v: string) {
		return this.is('ident', v);
	}
	private eat(t: Tok['t'], v?: string, why?: string) {
		if (!this.is(t, v)) this.fail(why ?? `expected \`${v ?? t}\`, found ${said(this.tok)}`);
		return this.toks[this.i++]!;
	}
	private skipNl() {
		while (this.is('nl') || this.is('punct', ';')) this.i++;
	}

	rule(): Read {
		this.skipNl();
		this.eat('ident', 'rule', `a rule starts with \`rule\`, found ${said(this.tok)}`);
		const head = this.is('label') ? this.args(true) : { pos: [], kw: new Map() };
		let once = false;
		let template: string | undefined;
		let understood: string | undefined;
		let whyNot: string | undefined;
		for (const [k, { v, tok }] of head.kw) {
			if (k === 'once' && typeof v === 'boolean') once = v;
			else if (k === 'template' && typeof v === 'string') template = v;
			else if (k === 'understood' && typeof v === 'string') understood = v;
			else if (k === 'whyNot' && typeof v === 'string') whyNot = v;
			else this.fail(`\`rule\` does not take \`${snake(k)}\``, tok);
		}
		const body = this.block();
		this.skipNl();
		if (!this.is('eof')) this.fail(`unexpected ${said(this.tok)} after the end of the rule`);
		// Not possible (`why_not:`): nothing more needed.
		if (whyNot !== undefined) return { whyNot, understood };
		if (!this.when) this.fail('missing `on`: when the rule is checked');
		return {
			when: this.when,
			nodes: lower(body),
			once,
			...(template ? { template } : {}),
			...(understood !== undefined ? { understood } : {})
		};
	}

	/** `do … end` or `{ … }`. */
	private block(): Stmt[] {
		if (this.is('punct', '{')) {
			this.i++;
			const body = this.body(['}']);
			this.eat('punct', '}');
			return body;
		}
		this.eat('ident', 'do', `expected \`do\` or \`{\`, found ${said(this.tok)}`);
		const body = this.body(['end']);
		this.eat('ident', 'end', 'missing `end`');
		return body;
	}

	/** Statements until one of `until` (not eaten). */
	private body(until: string[], top = true): Stmt[] {
		const out: Stmt[] = [];
		for (;;) {
			this.skipNl();
			if (this.is('eof') && until.includes('eof')) return out;
			if (this.is('eof')) this.fail(`missing \`${until[0]}\``);
			if (until.includes(String(this.tok.v)) && (this.is('ident') || this.is('punct'))) return out;
			if (this.word('supervised')) out.push(...this.supervisedBlock());
			else {
				const s = this.stmt(top);
				if (s) out.push(s);
			}
			if (this.is('eof') && until.includes('eof')) return out;
			if (!this.is('nl') && !this.is('punct', ';') && !until.includes(String(this.tok.v)))
				this.fail(`expected the end of the line, found ${said(this.tok)}`);
		}
	}

	private stmt(top: boolean): Stmt | null {
		const t = this.tok;
		// A trigger's name alone at the top of the rule (`daily(time: "08:00")`, as the AI may
		// write it): its `on`, left out; it can be nothing else there.
		const bare =
			top &&
			!this.when &&
			this.is('ident') &&
			String(this.tok.v) in TRIGGER_NAMES.in &&
			!(String(this.tok.v) in ACTION_NAMES.in);
		if (this.word('on') || bare) {
			if (!top) this.fail('`on` goes at the top of the rule, not inside an `if`');
			if (this.when) this.fail('a rule has only one `on`');
			if (!bare) this.i++;
			this.when = this.trigger();
			return null;
		}
		if (this.word('if')) return this.ifStmt();
		if (this.word('begin')) return this.tryStmt();
		if (this.word('retry')) this.fail('`retry` goes first in a `rescue`, alone on its line', t);
		if (this.word('expand')) {
			if (this.expanded) this.fail('what `expand` writes cannot `expand` again', t);
			this.i++;
			return this.expandOf(this.args(true), t);
		}
		if (
			this.is('ident') &&
			this.toks[this.i + 1]?.t === 'punct' &&
			this.toks[this.i + 1]?.v === '='
		) {
			if (this.expanded) this.fail('what `expand` writes cannot `ask`: it decides', t);
			const into = this.eat('ident').v as string;
			if (KEYWORDS.has(into)) this.fail(`\`${into}\` cannot name an answer`, t);
			if (this.asked.has(into)) this.fail(`\`${into}\` has already been asked`, t);
			this.i++;
			this.eat('ident', 'ask', `\`${into} =\` must be followed by \`ask\``);
			const a = this.args(true);
			const s = this.askOf(into, a, t);
			this.asked.add(into);
			return s;
		}
		if (this.is('ident')) {
			const name = this.eat('ident').v as string;
			const then = ACTION_NAMES.in[name];
			if (!then)
				this.fail(
					`unknown action \`${name}\`; the actions are ${Object.keys(ACTION_NAMES.in).join(', ')}`,
					t
				);
			return this.actStmt(then as RuleAct['then'], this.args(true), t);
		}
		this.fail(`unexpected ${said(t)}`);
	}

	/**
	 * `supervised do … end` (#711): its actions only with the person's yes, offered together. Only
	 * actions inside: what it looks at or asks goes before it.
	 */
	private supervisedBlock(): Stmt[] {
		const t = this.eat('ident');
		let body: Stmt[];
		if (this.is('punct', '{')) {
			this.i++;
			body = this.body(['}'], false);
			this.eat('punct', '}');
		} else {
			this.eat('ident', 'do', 'expected `do` or `{` after `supervised`');
			body = this.body(['end'], false);
			this.eat('ident', 'end', 'missing `end` of `supervised`');
		}
		if (!body.length) this.fail('`supervised` needs an action inside', t);
		if (body.some((s) => s.k !== 'do'))
			this.fail('`supervised` holds only actions: an `if` or an `ask` goes outside it', t);
		return body.map((s) => (s.k === 'do' ? { ...s, act: { ...s.act, supervised: true } } : s));
	}

	/** Inside a `begin` (#711): another cannot go in it. */
	private trying = false;

	/**
	 * `begin … rescue :offline, on_failure: :continue  retry 2, wait: 10 … end` (#711, phase 4):
	 * what it tries, what it attends to (none: any), tried again up to `retry` more times, then
	 * the rescue's steps; `on_failure: :continue`, if those fail too, go on.
	 */
	private tryStmt(): Stmt {
		const t = this.eat('ident');
		if (this.trying) this.fail('a `begin` cannot go inside another', t);
		let saidText = '';
		if (this.is('label')) {
			const l = this.eat('label');
			if (l.v !== 'said') this.fail(`\`begin\` does not take \`${snake(String(l.v))}\``, l);
			saidText = this.eat('string', undefined, '`said` is a quoted string').v as string;
		}
		this.trying = true;
		const body = this.body(['rescue', 'end'], false);
		if (!body.length) this.fail('`begin` needs something to try', t);
		this.eat('ident', 'rescue', 'a `begin` needs its `rescue`: what if it fails');
		const head = this.args(true);
		const errors = head.pos.map(({ v, tok, symbol }) => {
			const e = typeof v === 'string' && symbol ? valueIn('errors', v) : null;
			if (!e || !(RULE_ERRORS as readonly string[]).includes(e))
				this.fail(`\`rescue\` attends to ${wordsOut('errors', RULE_ERRORS)}`, tok);
			return e as RuleError;
		});
		let onFailure: RuleTry['try']['onFailure'] = 'parar';
		for (const [k, { v, tok }] of head.kw) {
			const word = typeof v === 'string' ? valueIn('onFailure', v) : null;
			if (k !== 'onFailure' || (word !== 'parar' && word !== 'seguir'))
				this.fail('`rescue` takes only `on_failure: :continue` (or `:stop`, as usual)', tok);
			onFailure = word as typeof onFailure;
		}
		this.skipNl();
		let retry = 0;
		let waitS = 0;
		if (this.word('retry')) {
			const rt = this.eat('ident');
			const a = this.args(true);
			const times = a.pos[0]?.v;
			if (
				typeof times !== 'number' ||
				!Number.isInteger(times) ||
				times < 1 ||
				times > MAX_RETRY ||
				a.pos.length > 1
			)
				this.fail(`\`retry\` says how many more times, from 1 to ${MAX_RETRY}`, rt);
			retry = times;
			for (const [k, { v, tok }] of a.kw) {
				if (k !== 'wait' || typeof v !== 'number' || v < 0 || v > MAX_RETRY_WAIT_S)
					this.fail(
						`\`retry\` takes only \`wait:\`, the seconds between, at most ${MAX_RETRY_WAIT_S}`,
						tok
					);
				waitS = v;
			}
		}
		const rescue = this.body(['end'], false);
		this.trying = false;
		this.eat('ident', 'end', 'missing `end` of the `begin`');
		return {
			k: 'try',
			try: { errors: [...new Set(errors)], retry, waitS, onFailure },
			body,
			rescue,
			said: saidText
		};
	}

	private ifStmt(): Stmt {
		this.eat('ident');
		const conds: Condition[] = [this.condition()];
		while (this.word('and')) {
			this.i++;
			conds.push(this.condition());
		}
		let saidText = '';
		if (this.is('punct', ',')) {
			this.i++;
			const l = this.eat('label', undefined, 'expected `said:` after the comma');
			if (l.v !== 'said') this.fail('expected `said:` after the comma', l);
			saidText = this.eat('string', undefined, '`said` is a quoted string').v as string;
		}
		if (this.is('punct', '{')) {
			this.i++;
			const then = this.body(['}'], false);
			this.eat('punct', '}');
			let other: Stmt[] = [];
			if (this.word('elsif')) other = [this.ifStmt()];
			else if (this.word('else')) {
				this.i++;
				this.elseSaid();
				this.eat('punct', '{', 'expected `{` after `else`');
				other = this.body(['}'], false);
				this.eat('punct', '}');
			}
			return { k: 'if', conds, said: saidText, then, else: other };
		}
		if (this.word('then')) this.i++;
		const then = this.body(['elsif', 'else', 'end'], false);
		let other: Stmt[] = [];
		if (this.word('elsif')) {
			// The rest, «elsif … end», is the «si no»: it eats the one «end».
			other = [this.ifStmt()];
			return { k: 'if', conds, said: saidText, then, else: other };
		}
		if (this.word('else')) {
			this.i++;
			this.elseSaid();
			other = this.body(['end'], false);
		}
		this.eat('ident', 'end', 'missing `end` of the `if`');
		return { k: 'if', conds, said: saidText, then, else: other };
	}

	/** `else, said: "…"`, as the AI may write it: an `else` is no step, so its sentence goes. */
	private elseSaid() {
		if (!this.is('punct', ',')) return;
		this.i++;
		const l = this.eat('label', undefined, 'expected `said:` after the comma');
		if (l.v !== 'said') this.fail('expected `said:` after the comma', l);
		this.eat('string', undefined, '`said` is a quoted string');
	}

	private condition(): Condition {
		let negate = false;
		if (this.word('not')) {
			this.i++;
			negate = true;
		}
		const t = this.eat('ident', undefined, `expected a condition, found ${said(this.tok)}`);
		const name = t.v as string;
		const kind = CONDITION_NAMES.in[name];
		if (kind) {
			const a = this.is('punct', '(') ? this.args(false) : { pos: [], kw: new Map() };
			return this.conditionOf(kind as Condition['kind'], negate, a, t);
		}
		// An answer asked before (`medico`, `dias > 3`, `tipo == "trabajo"`).
		if (KEYWORDS.has(name) || !this.asked.has(name))
			this.fail(
				`\`${name}\` is neither a condition nor an answer asked before; the conditions are ${Object.keys(CONDITION_NAMES.in).join(', ')}`,
				t
			);
		let compare: 'si' | 'mas_de' | 'menos_de' | 'es' = 'si';
		let value: string | number | null = null;
		if (this.is('punct', '>') || this.is('punct', '<')) {
			compare = this.tok.v === '>' ? 'mas_de' : 'menos_de';
			this.i++;
			value = this.eat('number', undefined, 'compared with a number').v as number;
		} else if (this.is('punct', '==')) {
			this.i++;
			const v = this.tok;
			if (v.t !== 'string' && v.t !== 'symbol') this.fail('`==` compares with one of its choices');
			this.i++;
			compare = 'es';
			value = v.v as string;
		}
		return { kind: 'respuesta', words: [], negate, answer: { name, compare, value } };
	}

	private conditionOf(kind: Condition['kind'], negate: boolean, a: Args, t: Tok): Condition {
		const own = CONDITION_FIELD[kind];
		const words: string[] = [];
		const c: Condition = { kind, words, negate };
		const name = CONDITION_NAMES.out[kind]!;
		for (const p of a.pos) {
			const word = own && p.symbol ? valueIn(own.field, p.v as string) : null;
			if (typeof p.v === 'string' && !p.symbol) words.push(p.v);
			else if (own && 'oneOf' in own && word && own.oneOf.includes(word) && !(own.field in c))
				Object.assign(c, { [own.field]: word });
			else this.fail(`\`${name}\` does not take ${said(p.tok)}`, p.tok);
		}
		if (own && 'oneOf' in own && !(own.field in c))
			this.fail(`\`${name}\` needs one of ${wordsOut(own.field, own.oneOf)}`, t);
		if (own && 'keys' in own)
			Object.assign(c, { [own.field]: this.object(a.kw, own.keys, name, t) });
		else if (a.kw.size)
			this.fail(`\`${name}\` does not take \`${snake([...a.kw.keys()][0]!)}\``, t);
		if (kind === 'respuesta' && !this.asked.has(c.answer!.name))
			this.fail(`\`${c.answer!.name}\` has not been asked before`, t);
		return c;
	}

	/** Its keys, all of them, each of its kind: an object. */
	private object(
		kw: Args['kw'],
		keys: Record<string, KeyType>,
		whose: string,
		t: Tok,
		all = true,
		names: Record<string, string> = {}
	) {
		const out: Record<string, Value> = {};
		const shown = (k: string) => `\`${snake(names[k] ?? k)}\``;
		for (const [k, { v: written, tok }] of kw) {
			const type = keys[k];
			if (!type) this.fail(`\`${whose}\` does not take ${shown(k)}`, tok);
			// Its words as the tree keeps them: `:rain` → «lluvia».
			const v =
				typeof written === 'string'
					? valueIn(k, written)
					: Array.isArray(written)
						? written.map((x) => (typeof x === 'string' ? valueIn(k, x) : x))
						: written;
			if (!fits(v, type))
				this.fail(
					`${shown(k)} cannot be ${JSON.stringify(written)}${type.oneOf ? `; it is one of ${wordsOut(k, type.oneOf)}` : ''}`,
					tok
				);
			out[k] =
				type.keys && v && typeof v === 'object' && !Array.isArray(v)
					? this.object(
							new Map(Object.entries(v).map(([kk, vv]) => [camel(kk), { v: vv, tok }])),
							type.keys,
							k,
							tok
						)
					: v;
		}
		if (all) {
			const missing = Object.keys(keys).find((k) => !(k in out) && !keys[k]!.types.includes('nil'));
			if (missing) this.fail(`\`${whose}\` is missing ${shown(missing)}`, t);
		}
		return out;
	}

	private trigger(): Trigger {
		const t = this.eat('ident', undefined, `\`on\` needs a trigger, found ${said(this.tok)}`);
		const name = t.v as string;
		const kind = TRIGGER_NAMES.in[name];
		if (!kind)
			this.fail(
				`unknown trigger \`${name}\`; the triggers are ${Object.keys(TRIGGER_NAMES.in).join(', ')}`,
				t
			);
		const a = this.is('punct', '(') ? this.args(false) : this.args(true);
		const words: string[] = [];
		for (const p of a.pos)
			if (typeof p.v === 'string' && !p.symbol) words.push(p.v);
			else this.fail(`\`${name}\` does not take ${said(p.tok)}`, p.tok);
		// `cycle:` and `moment:`, the tree's `plug` and `place`.
		const kw = new Map([...a.kw].map(([k, v]) => [TRIGGER_KEY_NAMES.in[k] ?? k, v]));
		const rest = this.object(kw, TRIGGER_KEYS, name, t, false, TRIGGER_KEY_NAMES.out);
		return { ...TRIGGER_DEFAULT, ...rest, kind, words } as Trigger;
	}

	/** `expand "what to think about", allow: [:notify]` (#711): steps the AI writes when reached. */
	private expandOf(a: Args, t: Tok): Stmt {
		const p = a.pos[0];
		if (!p || typeof p.v !== 'string' || p.symbol || a.pos.length > 1)
			this.fail('`expand` takes what to think about, as a quoted string', t);
		const allowed = a.kw.get('allow')?.v ?? [];
		if (!Array.isArray(allowed) || !allowed.every((x) => typeof x === 'string'))
			this.fail(
				`\`allow\` is a list of actions: ${Object.keys(ACTION_NAMES.in)
					.map((x) => `:${x}`)
					.join(', ')}`,
				t
			);
		const allow = (allowed as string[]).map((x) => {
			const then = ACTION_NAMES.in[x];
			if (!then)
				this.fail(
					`unknown action \`${x}\` in \`allow\`; the actions are ${Object.keys(ACTION_NAMES.in).join(', ')}`,
					t
				);
			return then as RuleAct['then'];
		});
		for (const k of a.kw.keys())
			if (!['allow', 'said'].includes(k)) this.fail(`\`expand\` does not take \`${snake(k)}\``, t);
		return {
			k: 'expand',
			expand: { prompt: p.v, allow: [...new Set(allow)] },
			said: this.saidOf(a, t)
		};
	}

	/** What an `expand` wrote (#711): statements alone, no `rule` nor `on`. */
	block_(): RuleNode[] {
		this.expanded = true;
		const body = this.body(['eof'], false);
		return lower(body);
	}

	private askOf(into: string, a: Args, t: Tok): Stmt {
		const q = a.pos[0];
		if (!q || typeof q.v !== 'string' || q.symbol || a.pos.length > 1)
			this.fail('`ask` takes the question, as a quoted string', t);
		const as = a.kw.get('as')?.v;
		const returns = typeof as === 'string' ? valueIn('returns', as) : null;
		if (!(ASK_RETURNS as readonly unknown[]).includes(returns))
			this.fail(`\`ask\` needs \`as:\`, one of ${wordsOut('returns', ASK_RETURNS)}`, t);
		const choices = a.kw.get('choices')?.v ?? [];
		if (!Array.isArray(choices) || !choices.every((c) => typeof c === 'string'))
			this.fail('`choices` is a list of strings', t);
		if (returns === 'opcion' ? choices.length < 2 : choices.length)
			this.fail('`choices` goes only with `as: :choice`, at least two', t);
		for (const k of a.kw.keys())
			if (!['as', 'choices', 'said'].includes(k))
				this.fail(`\`ask\` does not take \`${snake(k)}\``, t);
		return {
			k: 'ask',
			ask: { question: q.v, returns: returns as never, choices: choices as string[], into },
			said: this.saidOf(a, t)
		};
	}

	private saidOf(a: Args, t: Tok) {
		const s = a.kw.get('said');
		if (s && typeof s.v !== 'string') this.fail('`said` is a quoted string', t);
		return (s?.v as string | undefined) ?? '';
	}

	private actStmt(then: RuleAct['then'], a: Args, t: Tok): Stmt {
		const act: RuleAct = { then, notice: { ...NOTICE_DEFAULT } };
		const kw = new Map(a.kw);
		const saidText = this.saidOf(a, t);
		kw.delete('said');
		const say = kw.get('say');
		if (say) {
			if (typeof say.v !== 'boolean') this.fail('`say` is true or false', say.tok);
			act.say = say.v;
			kw.delete('say');
		}
		const name = ACTION_NAMES.out[then]!;
		if (then === 'avisar') {
			const text = a.pos[0];
			if (a.pos.length > 1 || (text && (typeof text.v !== 'string' || text.symbol)))
				this.fail('`notify` takes its text, as a quoted string', t);
			if (text) kw.set('text', { v: text.v, tok: text.tok });
			Object.assign(act.notice, this.object(kw, NOTICE_KEYS, name, t, false));
			if (!act.notice.text) this.fail('`notify` needs its text', t);
			return { k: 'do', act, said: saidText };
		}
		if (a.pos.length) this.fail(`\`${name}\` does not take ${said(a.pos[0]!.tok)}`, a.pos[0]!.tok);
		const notice = kw.get('notice');
		if (notice) {
			const v = notice.v;
			if (!v || typeof v !== 'object' || Array.isArray(v))
				this.fail('`notice` is a hash: {…}', notice.tok);
			const keys = new Map(
				Object.entries(v).map(([k, vv]) => [camel(k), { v: vv, tok: notice.tok }])
			);
			Object.assign(act.notice, this.object(keys, NOTICE_KEYS, 'notice', notice.tok, false));
			kw.delete('notice');
		}
		const own = ACT_FIELD[then];
		if (own) Object.assign(act, { [own.field]: this.object(kw, own.keys, name, t) });
		else if (kw.size) this.fail(`\`${name}\` does not take \`${snake([...kw.keys()][0]!)}\``, t);
		if (act.expense) {
			const { amount, ...rest } = act.expense as unknown as { amount: number };
			act.expense = { ...rest, total: Math.round(amount * 100) } as RuleAct['expense'];
		}
		return { k: 'do', act, said: saidText };
	}

	/** `(a, b, key: v)`, or without brackets until the end of the line (`untilLine`). */
	private args(untilLine: boolean): Args {
		const out: Args = { pos: [], kw: new Map() };
		const bracket = this.is('punct', '(');
		if (bracket) this.i++;
		else if (!untilLine) return out;
		const ends = () =>
			bracket
				? this.is('punct', ')')
				: this.is('nl') ||
					this.is('eof') ||
					this.is('punct', ';') ||
					this.is('punct', '}') ||
					this.word('end') ||
					this.word('do') ||
					// A block's «{», not a value's: not right after «key:» or «,».
					(this.is('punct', '{') &&
						this.toks[this.i - 1]?.t !== 'label' &&
						this.toks[this.i - 1]?.t !== 'punct');
		if (bracket) this.skipNl();
		while (!ends()) {
			const tok = this.tok;
			if (this.is('label')) {
				this.i++;
				const k = camel(tok.v as string);
				if (out.kw.has(k)) this.fail(`\`${tok.v}\` is given twice`, tok);
				if (bracket) this.skipNl();
				out.kw.set(k, { v: this.value(), tok });
			} else {
				if (out.kw.size) this.fail('positional arguments go before keyword arguments', tok);
				const symbol = this.is('symbol');
				out.pos.push({ v: this.value(), tok, symbol });
			}
			if (bracket) this.skipNl();
			if (this.is('punct', ',')) {
				this.i++;
				if (bracket) this.skipNl();
			}
			// Before a `key:` the comma may be left out, as the AI often does: it can only start one.
			else if (!ends() && !this.is('label'))
				this.fail(`expected \`,\` or the end, found ${said(this.tok)}`);
		}
		if (bracket) this.eat('punct', ')');
		return out;
	}

	private value(): Value {
		const t = this.tok;
		if (t.t === 'string' || t.t === 'symbol' || t.t === 'number') {
			this.i++;
			return t.v;
		}
		if (this.word('true') || this.word('false') || this.word('nil')) {
			this.i++;
			return t.v === 'nil' ? null : t.v === 'true';
		}
		if (this.is('punct', '[')) {
			this.i++;
			const list: Value[] = [];
			this.skipNl();
			while (!this.is('punct', ']')) {
				list.push(this.value());
				this.skipNl();
				if (this.is('punct', ',')) this.i++;
				else if (!this.is('punct', ']'))
					this.fail(`expected \`,\` or \`]\`, found ${said(this.tok)}`);
				this.skipNl();
			}
			this.i++;
			return list;
		}
		if (this.is('punct', '{')) {
			this.i++;
			const hash: Record<string, Value> = {};
			this.skipNl();
			while (!this.is('punct', '}')) {
				const k = this.eat('label', undefined, `expected \`key:\`, found ${said(this.tok)}`);
				this.skipNl();
				hash[k.v as string] = this.value();
				this.skipNl();
				if (this.is('punct', ',')) this.i++;
				else if (!this.is('punct', '}') && !this.is('label'))
					this.fail(`expected \`,\` or \`}\`, found ${said(this.tok)}`);
				this.skipNl();
			}
			this.i++;
			return hash;
		}
		this.fail(`expected a value, found ${said(t)}`);
	}
}

/** Statements as a tree's steps, «p1», «p2»… in the order they are written. */
export function lower(stmts: Stmt[]): RuleNode[] {
	const ids = new Map<Stmt, string>();
	const number = (list: Stmt[]) => {
		for (const s of list) {
			ids.set(s, `p${ids.size + 1}`);
			if (s.k === 'if') {
				number(s.then);
				number(s.else);
			}
			if (s.k === 'try') {
				number(s.body);
				number(s.rescue);
			}
		}
	};
	number(stmts);
	const nodes: RuleNode[] = [];
	const link = (list: Stmt[], after: string | null): string | null => {
		list.forEach((s, i) => {
			const next = i + 1 < list.length ? ids.get(list[i + 1]!)! : after;
			const id = ids.get(s)!;
			if (s.k === 'do') nodes.push({ id, said: s.said, do: s.act, next });
			else if (s.k === 'ask') nodes.push({ id, said: s.said, ask: s.ask, next });
			else if (s.k === 'expand') nodes.push({ id, said: s.said, expand: s.expand, next });
			else if (s.k === 'try')
				nodes.push({
					id,
					said: s.said,
					try: { ...s.try, body: link(s.body, null), rescue: link(s.rescue, null) },
					next
				});
			else
				nodes.push({
					id,
					said: s.said,
					if: s.conds,
					then: link(s.then, next),
					else: link(s.else, next)
				});
		});
		return list.length ? ids.get(list[0]!)! : after;
	};
	link(stmts, null);
	return nodes.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
}

/** A rule in Pizca read into its spec: `{ when, nodes, once }`; or why not, where. */
export function readRule(text: string): Read {
	return new Parser(lex(text)).rule();
}

/**
 * What an `expand` wrote (#711), its steps: statements only (ifs, actions, `supervised`), no
 * `rule`, `on`, `ask` nor `expand`. Nothing written (or only comments): nothing to do.
 */
export function readBlock(text: string): RuleNode[] {
	return new Parser(lex(text)).block_();
}

/** A rule in Pizca that is one: its spec; what is not one (`why_not:`), a `PizcaError`. */
export function parseRule(text: string) {
	const read = readRule(text);
	if (read.whyNot !== undefined) throw new PizcaError(1, 1, `not a rule: ${read.whyNot}`);
	return read;
}
