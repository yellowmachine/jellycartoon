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
import { PizcaError, type Pos } from './error.ts';
import {
	readRuleSyntax,
	readStepsSyntax,
	type SArg,
	type SExpr,
	type SIf,
	type SSaid,
	type SStmt
} from './syntax.ts';

/**
 * Pizca read (#711): the text of a rule, as the AI writes it, into its tree (#710). Its grammar
 * (pizca.ohm, syntax.ts) reads what is written; here, only what a rule has: one `on`,
 * `if`/`elsif`/`else`, the known conditions and actions, and `x = ask(…)`; each with the keys it
 * may have, of their kind. Anything else is a `PizcaError` saying where and what, to be told to the
 * AI so it writes it again.
 */

export { PizcaError };

type Value = string | number | boolean | null | Value[] | { [k: string]: Value };
type Args = {
	pos: { v: Value; at: number; symbol: boolean }[];
	kw: Map<string, { v: Value; at: number }>;
};

/** A piece of the tree as a message names it: `notify`, `arrive`, `x`. */
function shown(e: SExpr): string {
	switch (e.k) {
		case 'lit':
			return `\`${e.v === null ? 'nil' : String(e.v)}\``;
		case 'var':
		case 'call':
		case 'method':
		case 'field':
			return `\`${e.name}\``;
		case 'list':
		case 'index':
			return '`[`';
		case 'hash':
			return '`{`';
		case 'not':
			return '`not`';
		case 'if':
			return '`if`';
		case 'bin':
			return shown(e.a);
	}
}

/** Whether `v` is of `type`, with its words from its list. */
function fits(v: Value, type: KeyType): boolean {
	const kind =
		v === null
			? 'nil'
			: Array.isArray(v)
				? v.length && v.every((x) => typeof x === 'number')
					? 'numbers'
					: 'strings'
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

/**
 * A rule's syntax tree checked into its statements: the names it uses, the keys each takes and of
 * what kind, the answers asked before they are looked at; each said where it is wrong.
 */
class RuleCheck {
	/** The answers asked so far, by name: a condition after looks at one asked before. */
	private asked = new Set<string>();
	private when: Trigger | null = null;
	/** Inside a `begin` (#711): another cannot go in it. */
	private trying = false;

	/** `expanded`: what an `expand` wrote (#711), only what does or looks, nothing that asks again. */
	constructor(
		private pos: (at: number) => Pos,
		private expanded = false
	) {}

	private fail(why: string, at: number): never {
		const p = this.pos(at);
		throw new PizcaError(p.line, p.col, why);
	}

	rule(head: SArg[], body: SStmt[], endAt: number): Read {
		const h = this.args(head);
		const first = h.pos[0];
		if (first) this.fail(`expected \`do\` or \`{\`, found \`${String(first.v)}\``, first.at);
		let once = false;
		let template: string | undefined;
		let understood: string | undefined;
		let whyNot: string | undefined;
		for (const [k, { v, at }] of h.kw) {
			if (k === 'once' && typeof v === 'boolean') once = v;
			else if (k === 'template' && typeof v === 'string') template = v;
			else if (k === 'understood' && typeof v === 'string') understood = v;
			else if (k === 'whyNot' && typeof v === 'string') whyNot = v;
			else this.fail(`\`rule\` does not take \`${snake(k)}\``, at);
		}
		const stmts = this.body(body, true);
		// Not possible (`why_not:`): nothing more needed.
		if (whyNot !== undefined) return { whyNot, understood };
		if (!this.when) this.fail('missing `on`: when the rule is checked', endAt);
		return {
			when: this.when,
			nodes: lower(stmts),
			once,
			...(template ? { template } : {}),
			...(understood !== undefined ? { understood } : {})
		};
	}

	/** What an `expand` wrote (#711): statements alone, no `rule` nor `on`. */
	steps(body: SStmt[]): RuleNode[] {
		return lower(this.body(body, false));
	}

	private body(list: SStmt[], top: boolean): Stmt[] {
		const out: Stmt[] = [];
		for (const s of list) {
			if (s.k === 'supervised') out.push(...this.supervised(s.body, s.at));
			else {
				const st = this.stmt(s, top);
				if (st) out.push(st);
			}
		}
		return out;
	}

	private stmt(s: SStmt, top: boolean): Stmt | null {
		// A trigger's name alone at the top of the rule (`daily(time: "08:00")`, as the AI may
		// write it): its `on`, left out; it can be nothing else there.
		const bare =
			s.k === 'expr' &&
			s.e.k === 'call' &&
			top &&
			!this.when &&
			s.e.name in TRIGGER_NAMES.in &&
			!(s.e.name in ACTION_NAMES.in);
		if (s.k === 'on' || bare) {
			if (!top) this.fail('`on` goes at the top of the rule, not inside an `if`', s.at);
			if (this.when) this.fail('a rule has only one `on`', s.at);
			this.when = this.trigger(s.k === 'on' ? s.call : (s.e as SExpr & { k: 'call' }));
			return null;
		}
		switch (s.k) {
			case 'if':
				return this.ifStmt(s);
			case 'begin':
				return this.tryStmt(s);
			case 'retry':
				this.fail('`retry` goes first in a `rescue`, alone on its line', s.at);
			// eslint-disable-next-line no-fallthrough
			case 'for':
			case 'return':
				this.fail(`\`${s.k}\` is not available in a rule`, s.at);
			// eslint-disable-next-line no-fallthrough
			case 'assign': {
				if (this.expanded) this.fail('what `expand` writes cannot `ask`: it decides', s.at);
				if (s.target.k !== 'var')
					this.fail('only an answer is given a name: `x = ask(…)`', s.target.at);
				const into = s.target.name;
				if (KEYWORDS.has(into)) this.fail(`\`${into}\` cannot name an answer`, s.at);
				if (this.asked.has(into)) this.fail(`\`${into}\` has already been asked`, s.at);
				if (s.value.k !== 'call' || s.value.name !== 'ask')
					this.fail(`\`${into} =\` must be followed by \`ask\``, s.value.at);
				const st = this.askOf(into, this.args(s.value.args), s.at);
				this.asked.add(into);
				return st;
			}
			case 'expr': {
				const e = s.e;
				if (e.k !== 'call') this.fail(`unexpected ${shown(e)}`, s.at);
				if (e.name === 'expand') {
					if (this.expanded) this.fail('what `expand` writes cannot `expand` again', s.at);
					return this.expandOf(this.args(e.args), s.at);
				}
				const then = ACTION_NAMES.in[e.name];
				if (!then)
					this.fail(
						`unknown action \`${e.name}\`; the actions are ${Object.keys(ACTION_NAMES.in).join(', ')}`,
						s.at
					);
				return this.actStmt(then as RuleAct['then'], this.args(e.args), s.at);
			}
			case 'supervised':
				return null;
		}
	}

	/**
	 * `supervised do … end` (#711): its actions only with the person's yes, offered together. Only
	 * actions inside: what it looks at or asks goes before it.
	 */
	private supervised(list: SStmt[], at: number): Stmt[] {
		const body = this.body(list, false);
		if (!body.length) this.fail('`supervised` needs an action inside', at);
		if (body.some((s) => s.k !== 'do'))
			this.fail('`supervised` holds only actions: an `if` or an `ask` goes outside it', at);
		return body.map((s) => (s.k === 'do' ? { ...s, act: { ...s.act, supervised: true } } : s));
	}

	/**
	 * `begin … rescue :offline, on_failure: :continue  retry 2, wait: 10 … end` (#711, phase 4):
	 * what it tries, what it attends to (none: any), tried again up to `retry` more times, then
	 * the rescue's steps; `on_failure: :continue`, if those fail too, go on.
	 */
	private tryStmt(s: Extract<SStmt, { k: 'begin' }>): Stmt {
		if (this.trying) this.fail('a `begin` cannot go inside another', s.at);
		let saidText = '';
		if (s.said) {
			if (s.said.label !== 'said')
				this.fail(`\`begin\` does not take \`${snake(s.said.label)}\``, s.said.at);
			saidText = s.said.text;
		}
		this.trying = true;
		const body = this.body(s.body, false);
		if (!body.length) this.fail('`begin` needs something to try', s.at);
		if (!s.rescue) this.fail('a `begin` needs its `rescue`: what if it fails', s.at);
		const head = this.args(s.rescue.args);
		const errors = head.pos.map(({ v, at, symbol }) => {
			const e = typeof v === 'string' && symbol ? valueIn('errors', v) : null;
			if (!e || !(RULE_ERRORS as readonly string[]).includes(e))
				this.fail(`\`rescue\` attends to ${wordsOut('errors', RULE_ERRORS)}`, at);
			return e as RuleError;
		});
		let onFailure: RuleTry['try']['onFailure'] = 'parar';
		for (const [k, { v, at }] of head.kw) {
			const word = typeof v === 'string' ? valueIn('onFailure', v) : null;
			if (k !== 'onFailure' || (word !== 'parar' && word !== 'seguir'))
				this.fail('`rescue` takes only `on_failure: :continue` (or `:stop`, as usual)', at);
			onFailure = word as typeof onFailure;
		}
		let rest = s.rescue.body;
		let retry = 0;
		let waitS = 0;
		const first = rest[0];
		if (first?.k === 'retry') {
			rest = rest.slice(1);
			const a = this.args(first.args);
			const times = a.pos[0]?.v;
			if (
				typeof times !== 'number' ||
				!Number.isInteger(times) ||
				times < 1 ||
				times > MAX_RETRY ||
				a.pos.length > 1
			)
				this.fail(`\`retry\` says how many more times, from 1 to ${MAX_RETRY}`, first.at);
			retry = times;
			for (const [k, { v, at }] of a.kw) {
				if (k !== 'wait' || typeof v !== 'number' || v < 0 || v > MAX_RETRY_WAIT_S)
					this.fail(
						`\`retry\` takes only \`wait:\`, the seconds between, at most ${MAX_RETRY_WAIT_S}`,
						at
					);
				waitS = v;
			}
		}
		const rescue = this.body(rest, false);
		this.trying = false;
		return {
			k: 'try',
			try: { errors: [...new Set(errors)], retry, waitS, onFailure },
			body,
			rescue,
			said: saidText
		};
	}

	private saidText(said: SSaid | null) {
		if (!said) return '';
		if (said.label !== 'said') this.fail('expected `said:` after the comma', said.at);
		return said.text;
	}

	private ifStmt(s: SIf): Stmt {
		const conds: Condition[] = [];
		const flat = (e: SExpr) => {
			if (e.k === 'bin' && e.op === 'and') {
				flat(e.a);
				flat(e.b);
			} else conds.push(this.condition(e));
		};
		flat(s.cond);
		const saidText = this.saidText(s.said);
		const then = this.body(s.then, false);
		// An `else` is no step: its sentence, as the AI may write it, goes.
		this.saidText(s.elseSaid);
		const other = this.body(s.else, false);
		return { k: 'if', conds, said: saidText, then, else: other };
	}

	private condition(e: SExpr): Condition {
		let negate = false;
		if (e.k === 'not') {
			negate = true;
			e = e.a;
		}
		if (e.k === 'bin' && e.op === 'or')
			this.fail('a rule has no `or`: each case goes in its own `if`', e.at);
		if (e.k === 'call' || e.k === 'var') {
			const kind = CONDITION_NAMES.in[e.name];
			if (kind)
				return this.conditionOf(
					kind as Condition['kind'],
					negate,
					this.args(e.k === 'call' ? e.args : []),
					e.at
				);
		}
		// An answer asked before (`medico`, `dias > 3`, `tipo == "trabajo"`).
		const answer = e.k === 'bin' ? e.a : e;
		if (answer.k !== 'var' && answer.k !== 'call')
			this.fail(`expected a condition, found ${shown(answer)}`, answer.at);
		const name = answer.name;
		if (answer.k === 'call' || KEYWORDS.has(name) || !this.asked.has(name))
			this.fail(
				`\`${name}\` is neither a condition nor an answer asked before; the conditions are ${Object.keys(CONDITION_NAMES.in).join(', ')}`,
				answer.at
			);
		let compare: 'si' | 'mas_de' | 'menos_de' | 'es' = 'si';
		let value: string | number | null = null;
		if (e.k === 'bin') {
			const b = e.b;
			if (e.op === '>' || e.op === '<') {
				compare = e.op === '>' ? 'mas_de' : 'menos_de';
				if (b.k !== 'lit' || typeof b.v !== 'number') this.fail('compared with a number', b.at);
				value = b.v;
			} else if (e.op === '==') {
				if (b.k !== 'lit' || typeof b.v !== 'string')
					this.fail('`==` compares with one of its choices', b.at);
				compare = 'es';
				value = b.v;
			} else this.fail(`an answer is compared with \`>\`, \`<\` or \`==\`, not \`${e.op}\``, e.at);
		}
		return { kind: 'respuesta', words: [], negate, answer: { name, compare, value } };
	}

	private conditionOf(kind: Condition['kind'], negate: boolean, a: Args, at: number): Condition {
		const own = CONDITION_FIELD[kind];
		const words: string[] = [];
		const c: Condition = { kind, words, negate };
		const name = CONDITION_NAMES.out[kind]!;
		for (const p of a.pos) {
			const word = own && p.symbol ? valueIn(own.field, p.v as string) : null;
			if (typeof p.v === 'string' && !p.symbol) words.push(p.v);
			else if (own && 'oneOf' in own && word && own.oneOf.includes(word) && !(own.field in c))
				Object.assign(c, { [own.field]: word });
			else this.fail(`\`${name}\` does not take \`${String(p.v)}\``, p.at);
		}
		if (own && 'oneOf' in own && !(own.field in c))
			this.fail(`\`${name}\` needs one of ${wordsOut(own.field, own.oneOf)}`, at);
		if (own && 'keys' in own)
			Object.assign(c, { [own.field]: this.object(a.kw, own.keys, name, at) });
		else if (a.kw.size)
			this.fail(`\`${name}\` does not take \`${snake([...a.kw.keys()][0]!)}\``, at);
		if (kind === 'respuesta' && !this.asked.has(c.answer!.name))
			this.fail(`\`${c.answer!.name}\` has not been asked before`, at);
		return c;
	}

	/** Its keys, all of them, each of its kind: an object. */
	private object(
		kw: Args['kw'],
		keys: Record<string, KeyType>,
		whose: string,
		at: number,
		all = true,
		names: Record<string, string> = {}
	) {
		const out: Record<string, Value> = {};
		const shownKey = (k: string) => `\`${snake(names[k] ?? k)}\``;
		for (const [k, { v: written, at: kat }] of kw) {
			const type = keys[k];
			if (!type) this.fail(`\`${whose}\` does not take ${shownKey(k)}`, kat);
			// Its words as the tree keeps them: `:rain` → «lluvia».
			const v =
				typeof written === 'string'
					? valueIn(k, written)
					: Array.isArray(written)
						? written.map((x) => (typeof x === 'string' ? valueIn(k, x) : x))
						: written;
			if (!fits(v, type))
				this.fail(
					`${shownKey(k)} cannot be ${JSON.stringify(written)}${type.oneOf ? `; it is one of ${wordsOut(k, type.oneOf)}` : ''}`,
					kat
				);
			out[k] =
				type.keys && v && typeof v === 'object' && !Array.isArray(v)
					? this.object(
							new Map(Object.entries(v).map(([kk, vv]) => [camel(kk), { v: vv, at: kat }])),
							type.keys,
							k,
							kat
						)
					: v;
		}
		if (all) {
			const missing = Object.keys(keys).find((k) => !(k in out) && !keys[k]!.types.includes('nil'));
			if (missing) this.fail(`\`${whose}\` is missing ${shownKey(missing)}`, at);
		}
		return out;
	}

	private trigger(call: SExpr & { k: 'call' }): Trigger {
		const name = call.name;
		const kind = TRIGGER_NAMES.in[name];
		if (!kind)
			this.fail(
				`unknown trigger \`${name}\`; the triggers are ${Object.keys(TRIGGER_NAMES.in).join(', ')}`,
				call.at
			);
		const a = this.args(call.args);
		const words: string[] = [];
		for (const p of a.pos)
			if (typeof p.v === 'string' && !p.symbol) words.push(p.v);
			else this.fail(`\`${name}\` does not take \`${String(p.v)}\``, p.at);
		// `cycle:` and `moment:`, the tree's `plug` and `place`.
		const kw = new Map([...a.kw].map(([k, v]) => [TRIGGER_KEY_NAMES.in[k] ?? k, v]));
		const rest = this.object(kw, TRIGGER_KEYS, name, call.at, false, TRIGGER_KEY_NAMES.out);
		return { ...TRIGGER_DEFAULT, ...rest, kind, words } as Trigger;
	}

	/** `expand "what to think about", allow: [:notify]` (#711): steps the AI writes when reached. */
	private expandOf(a: Args, at: number): Stmt {
		const p = a.pos[0];
		if (!p || typeof p.v !== 'string' || p.symbol || a.pos.length > 1)
			this.fail('`expand` takes what to think about, as a quoted string', at);
		const allowed = a.kw.get('allow')?.v ?? [];
		if (!Array.isArray(allowed) || !allowed.every((x) => typeof x === 'string'))
			this.fail(
				`\`allow\` is a list of actions: ${Object.keys(ACTION_NAMES.in)
					.map((x) => `:${x}`)
					.join(', ')}`,
				at
			);
		const allow = (allowed as string[]).map((x) => {
			const then = ACTION_NAMES.in[x];
			if (!then)
				this.fail(
					`unknown action \`${x}\` in \`allow\`; the actions are ${Object.keys(ACTION_NAMES.in).join(', ')}`,
					at
				);
			return then as RuleAct['then'];
		});
		for (const k of a.kw.keys())
			if (!['allow', 'said'].includes(k)) this.fail(`\`expand\` does not take \`${snake(k)}\``, at);
		return {
			k: 'expand',
			expand: { prompt: p.v, allow: [...new Set(allow)] },
			said: this.saidOf(a, at)
		};
	}

	private askOf(into: string, a: Args, at: number): Stmt {
		const q = a.pos[0];
		if (!q || typeof q.v !== 'string' || q.symbol || a.pos.length > 1)
			this.fail('`ask` takes the question, as a quoted string', at);
		const as = a.kw.get('as')?.v;
		const returns = typeof as === 'string' ? valueIn('returns', as) : null;
		if (!(ASK_RETURNS as readonly unknown[]).includes(returns))
			this.fail(`\`ask\` needs \`as:\`, one of ${wordsOut('returns', ASK_RETURNS)}`, at);
		const choices = a.kw.get('choices')?.v ?? [];
		if (!Array.isArray(choices) || !choices.every((c) => typeof c === 'string'))
			this.fail('`choices` is a list of strings', at);
		if (returns === 'opcion' ? choices.length < 2 : choices.length)
			this.fail('`choices` goes only with `as: :choice`, at least two', at);
		for (const k of a.kw.keys())
			if (!['as', 'choices', 'said'].includes(k))
				this.fail(`\`ask\` does not take \`${snake(k)}\``, at);
		return {
			k: 'ask',
			ask: { question: q.v, returns: returns as never, choices: choices as string[], into },
			said: this.saidOf(a, at)
		};
	}

	private saidOf(a: Args, at: number) {
		const s = a.kw.get('said');
		if (s && typeof s.v !== 'string') this.fail('`said` is a quoted string', at);
		return (s?.v as string | undefined) ?? '';
	}

	private actStmt(then: RuleAct['then'], a: Args, at: number): Stmt {
		const act: RuleAct = { then, notice: { ...NOTICE_DEFAULT } };
		const kw = new Map(a.kw);
		const saidText = this.saidOf(a, at);
		kw.delete('said');
		const say = kw.get('say');
		if (say) {
			if (typeof say.v !== 'boolean') this.fail('`say` is true or false', say.at);
			act.say = say.v;
			kw.delete('say');
		}
		const name = ACTION_NAMES.out[then]!;
		if (then === 'avisar') {
			const text = a.pos[0];
			if (a.pos.length > 1 || (text && (typeof text.v !== 'string' || text.symbol)))
				this.fail('`notify` takes its text, as a quoted string', at);
			if (text) kw.set('text', { v: text.v, at: text.at });
			Object.assign(act.notice, this.object(kw, NOTICE_KEYS, name, at, false));
			if (!act.notice.text) this.fail('`notify` needs its text', at);
			return { k: 'do', act, said: saidText };
		}
		if (a.pos.length)
			this.fail(`\`${name}\` does not take \`${String(a.pos[0]!.v)}\``, a.pos[0]!.at);
		const notice = kw.get('notice');
		if (notice) {
			const v = notice.v;
			if (!v || typeof v !== 'object' || Array.isArray(v))
				this.fail('`notice` is a hash: {…}', notice.at);
			const keys = new Map(
				Object.entries(v).map(([k, vv]) => [camel(k), { v: vv, at: notice.at }])
			);
			Object.assign(act.notice, this.object(keys, NOTICE_KEYS, 'notice', notice.at, false));
			kw.delete('notice');
		}
		const own = ACT_FIELD[then];
		if (own) Object.assign(act, { [own.field]: this.object(kw, own.keys, name, at) });
		else if (kw.size) this.fail(`\`${name}\` does not take \`${snake([...kw.keys()][0]!)}\``, at);
		if (act.expense) {
			const { amount, ...rest } = act.expense as unknown as { amount: number };
			act.expense = { ...rest, total: Math.round(amount * 100) } as RuleAct['expense'];
		}
		return { k: 'do', act, said: saidText };
	}

	/** A call's arguments as data: values, never expressions; each name once, after the values. */
	private args(list: SArg[]): Args {
		const out: Args = { pos: [], kw: new Map() };
		for (const a of list) {
			if (a.key !== null) {
				const k = camel(a.key);
				if (out.kw.has(k)) this.fail(`\`${a.key}\` is given twice`, a.at);
				out.kw.set(k, { v: this.value(a.value), at: a.at });
			} else {
				if (out.kw.size) this.fail('positional arguments go before keyword arguments', a.at);
				out.pos.push({
					v: this.value(a.value),
					at: a.at,
					symbol: a.value.k === 'lit' && !!a.value.sym
				});
			}
		}
		return out;
	}

	private value(e: SExpr): Value {
		if (e.k === 'lit') return e.v;
		if (e.k === 'list') return e.items.map((x) => this.value(x));
		if (e.k === 'hash') {
			const hash: Record<string, Value> = {};
			for (const p of e.pairs) hash[p.key] = this.value(p.value);
			return hash;
		}
		this.fail(`expected a value, found ${shown(e)}`, e.at);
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
	const { tree, pos } = readRuleSyntax(text);
	return new RuleCheck(pos).rule(tree.head, tree.body, text.length);
}

/**
 * What an `expand` wrote (#711), its steps: statements only (ifs, actions, `supervised`), no
 * `rule`, `on`, `ask` nor `expand`. Nothing written (or only comments): nothing to do.
 */
export function readBlock(text: string): RuleNode[] {
	const { tree, pos } = readStepsSyntax(text);
	return new RuleCheck(pos, true).steps(tree);
}

/** A rule in Pizca that is one: its spec; what is not one (`why_not:`), a `PizcaError`. */
export function parseRule(text: string) {
	const read = readRule(text);
	if (read.whyNot !== undefined) throw new PizcaError(1, 1, `not a rule: ${read.whyNot}`);
	return read;
}
