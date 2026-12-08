import {
	isAsk,
	isDo,
	isExpand,
	isIf,
	isTry,
	type RuleTry,
	nodesOf,
	type Condition,
	type RuleAct,
	type RuleNode,
	type RuleSpec
} from '#lib/rules.ts';
import {
	ACT_FIELD,
	CONDITION_FIELD,
	ACTION_NAMES,
	CONDITION_NAMES,
	TRIGGER_KEY_NAMES,
	TRIGGER_NAMES,
	valueOut,
	IDENT,
	KEYWORDS,
	NOTICE_DEFAULT,
	SYMBOL_KEYS,
	TRIGGER_DEFAULT,
	snake
} from './shape.ts';

/**
 * A rule written in Pizca (#711): its tree (#710) as code, `if … elsif … else … end` where both
 * sides meet again, so it reads top to bottom. A tree that is not so (one step reached from two
 * places that are not the two sides of one «si») is written with that step twice: it does the same.
 */

/** A rule's steps as Pizca's statements, before they are written. */
export type Stmt =
	| { k: 'if'; conds: Condition[]; said: string; then: Stmt[]; else: Stmt[] }
	| { k: 'do'; act: RuleAct; said: string }
	| { k: 'ask'; ask: Extract<RuleNode, { ask: unknown }>['ask']; said: string }
	| { k: 'expand'; expand: Extract<RuleNode, { expand: unknown }>['expand']; said: string }
	| {
			k: 'try';
			try: Omit<RuleTry['try'], 'body' | 'rescue'>;
			body: Stmt[];
			rescue: Stmt[];
			said: string;
	  };

/** At most this many statements written: a tree written twice over and over. */
const MAX_WRITTEN = 200;

/** A list of steps as statements, each «si» with its two sides until they meet again. */
export function structure(nodes: RuleNode[]): Stmt[] {
	const byId = new Map(nodes.map((n) => [n.id, n]));
	const nextOf = (n: RuleNode) => (isIf(n) ? [n.then, n.else] : [n.next]);
	// What every way on from a step goes through (its post-dominators), «fin» for the end.
	const END = '\u0000fin';
	const through = new Map<string, Set<string>>();
	const pdom = (id: string | null, on = new Set<string>()): Set<string> => {
		if (!id || !byId.has(id) || on.has(id)) return new Set([END]);
		const kept = through.get(id);
		if (kept) return kept;
		on.add(id);
		const sets = nextOf(byId.get(id)!).map((next) => pdom(next, on));
		on.delete(id);
		const all = new Set([id, ...sets[0]!].filter((x) => sets.every((s) => s.has(x)) || x === id));
		through.set(id, all);
		return all;
	};
	// Where both sides of a «si» meet: the first step every way on from it goes through.
	const joinOf = (n: RuleNode) => {
		const after = [...pdom(n.id)].filter((x) => x !== n.id && x !== END);
		return after.find((c) => after.every((o) => pdom(c).has(o))) ?? null;
	};
	let written = 0;
	const seq = (from: string | null, stop: string | null): Stmt[] => {
		const out: Stmt[] = [];
		let id = from;
		while (id && id !== stop && byId.has(id)) {
			if (++written > MAX_WRITTEN) throw new Error('Una regla demasiado enredada para escribirla.');
			const n = byId.get(id)!;
			if (isDo(n)) {
				out.push({ k: 'do', act: n.do, said: n.said });
				id = n.next;
			} else if (isAsk(n)) {
				out.push({ k: 'ask', ask: n.ask, said: n.said });
				id = n.next;
			} else if (isExpand(n)) {
				out.push({ k: 'expand', expand: n.expand, said: n.said });
				id = n.next;
			} else if (isTry(n)) {
				const { body, rescue, ...rest } = n.try;
				out.push({
					k: 'try',
					try: rest,
					body: seq(body, null),
					rescue: seq(rescue, null),
					said: n.said
				});
				id = n.next;
			} else {
				const join = joinOf(n);
				const end = join ?? stop;
				out.push({
					k: 'if',
					conds: n.if,
					said: n.said,
					then: seq(n.then, end),
					else: seq(n.else, end)
				});
				id = join && join !== stop ? join : null;
			}
		}
		return out;
	};
	return seq(nodes[0]?.id ?? null, null);
}

export const quote = (s: string) =>
	`"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;

/** A value as Pizca writes it; `key`, whose it is (its words, as symbols). */
export function valueOf(v: unknown, key?: string): string {
	if (v === null || v === undefined) return 'nil';
	if (typeof v === 'boolean' || typeof v === 'number') return String(v);
	if (typeof v === 'string') {
		const word = key ? valueOut(key, v) : v;
		return key && SYMBOL_KEYS.has(key) && IDENT.test(word) ? `:${word}` : quote(word);
	}
	if (Array.isArray(v)) return `[${v.map((x) => valueOf(x, key)).join(', ')}]`;
	return `{${kwargs(v as Record<string, unknown>).join(', ')}}`;
}

/** `minutes_before: 30`, each that is set. */
const kwargs = (o: Record<string, unknown>, names: Record<string, string> = {}) =>
	Object.entries(o)
		.filter(([, v]) => v !== undefined)
		.map(([k, v]) => `${snake(names[k] ?? k)}: ${valueOf(v, k)}`);

const call = (name: string, args: string[]) => (args.length ? `${name}(${args.join(', ')})` : name);

/** An answer's name written bare (`medico`), unless it could be read as something else. */
const bareName = (name: string) =>
	IDENT.test(name) && !KEYWORDS.has(name) && !(name in CONDITION_NAMES.in);

export function conditionOf(c: Condition): string {
	const not = c.negate ? 'not ' : '';
	const a = c.answer;
	if (c.kind === 'respuesta' && a && !c.words.length && bareName(a.name)) {
		const bare =
			a.compare === 'si'
				? a.name
				: a.compare === 'es'
					? `${a.name} == ${valueOf(a.value)}`
					: `${a.name} ${a.compare === 'mas_de' ? '>' : '<'} ${valueOf(a.value)}`;
		return not + bare;
	}
	const args = c.words.map(quote);
	const own = CONDITION_FIELD[c.kind];
	const v = own ? c[own.field] : undefined;
	if (own && v !== null && v !== undefined) {
		if ('keys' in own) args.push(...kwargs(v as unknown as Record<string, unknown>));
		else {
			const word = valueOut(own.field, String(v));
			args.push(IDENT.test(word) ? `:${word}` : quote(word));
		}
	}
	return not + call(CONDITION_NAMES.out[c.kind]!, args);
}

/** A notice's keys that are not as usual. */
const noticeChanged = (n: RuleAct['notice']) =>
	Object.fromEntries(
		Object.entries(n).filter(
			([k, v]) => JSON.stringify(v) !== JSON.stringify(NOTICE_DEFAULT[k as keyof typeof n])
		)
	);

export function actOf(a: RuleAct, said: string): string {
	const args: string[] = [];
	if (a.then === 'avisar') {
		const { text, ...rest } = noticeChanged(a.notice);
		if (text !== undefined) args.push(quote(String(text)));
		args.push(...kwargs(rest));
	} else {
		const own = ACT_FIELD[a.then];
		const v = own ? a[own.field] : undefined;
		// Other rules (#741): by their numbers, how they read is the tree's only.
		if (a.rules) args.push(`ids: ${valueOf(a.rules.ids)}`);
		else if (v && a.then === 'gasto' && a.expense) {
			const { total, ...rest } = a.expense;
			args.push(...kwargs({ amount: total / 100, ...rest }));
		} else if (v) args.push(...kwargs(v as unknown as Record<string, unknown>));
		const notice = noticeChanged(a.notice);
		if (Object.keys(notice).length) args.push(`notice: ${valueOf(notice)}`);
	}
	if (a.say !== undefined) args.push(`say: ${a.say}`);
	if (said) args.push(`said: ${quote(said)}`);
	return call(ACTION_NAMES.out[a.then]!, args);
}

function lines(stmts: Stmt[], depth: number): string[] {
	const pad = '  '.repeat(depth);
	const out: string[] = [];
	for (const [i, s] of stmts.entries()) {
		// Those that need a yes (#711), together in one `supervised` block.
		if (s.k === 'do' && s.act.supervised) {
			const before = stmts[i - 1];
			if (!(before?.k === 'do' && before.act.supervised)) out.push(`${pad}supervised do`);
			out.push(`${pad}  ${actOf(s.act, s.said)}`);
			const after = stmts[i + 1];
			if (!(after?.k === 'do' && after.act.supervised)) out.push(`${pad}end`);
		} else if (s.k === 'do') out.push(pad + actOf(s.act, s.said));
		else if (s.k === 'try') {
			const t = s.try;
			out.push(`${pad}begin${s.said ? ` said: ${quote(s.said)}` : ''}`);
			out.push(...lines(s.body, depth + 1));
			const head = [
				...t.errors.map((e) => `:${valueOut('errors', e)}`),
				...(t.onFailure === 'seguir' ? ['on_failure: :continue'] : [])
			];
			out.push(`${pad}rescue${head.length ? ` ${head.join(', ')}` : ''}`);
			if (t.retry) out.push(`${pad}  retry ${t.retry}${t.waitS ? `, wait: ${t.waitS}` : ''}`);
			out.push(...lines(s.rescue, depth + 1), `${pad}end`);
		} else if (s.k === 'expand') {
			const args = [quote(s.expand.prompt)];
			if (s.expand.allow.length)
				args.push(`allow: [${s.expand.allow.map((a) => `:${ACTION_NAMES.out[a]}`).join(', ')}]`);
			if (s.said) args.push(`said: ${quote(s.said)}`);
			out.push(`${pad}expand ${args.join(', ')}`);
		} else if (s.k === 'ask') {
			const args = [quote(s.ask.question), `as: :${valueOut('returns', s.ask.returns)}`];
			if (s.ask.choices.length) args.push(`choices: ${valueOf(s.ask.choices)}`);
			if (s.said) args.push(`said: ${quote(s.said)}`);
			out.push(`${pad}${s.ask.into} = ask(${args.join(', ')})`);
		} else {
			// «elsif» for a «si no» that is only another «si».
			let at: Extract<Stmt, { k: 'if' }> = s;
			let word = 'if';
			for (;;) {
				const said = at.said ? `, said: ${quote(at.said)}` : '';
				out.push(`${pad}${word} ${at.conds.map(conditionOf).join(' and ')}${said}`);
				out.push(...lines(at.then, depth + 1));
				const only = at.else.length === 1 ? at.else[0]! : null;
				if (only?.k === 'if') {
					at = only;
					word = 'elsif';
					continue;
				}
				if (at.else.length) out.push(`${pad}else`, ...lines(at.else, depth + 1));
				break;
			}
			out.push(`${pad}end`);
		}
	}
	return out;
}

/** A rule's spec in Pizca: how it starts (`on`), and its steps. */
export function printRule(spec: RuleSpec): string {
	const { kind, words, ...rest } = spec.when;
	const when = Object.fromEntries(
		Object.entries(rest).filter(
			([k, v]) => v !== undefined && TRIGGER_DEFAULT[k as keyof typeof TRIGGER_DEFAULT] !== v
		)
	);
	const head = [
		...(spec.once ? ['once: true'] : []),
		...(spec.template ? [`template: ${quote(spec.template)}`] : [])
	];
	return [
		`rule${head.length ? ` ${head.join(', ')}` : ''} do`,
		`  on ${call(TRIGGER_NAMES.out[kind]!, [...words.map(quote), ...kwargs(when, TRIGGER_KEY_NAMES.out)])}`,
		...lines(structure(nodesOf(spec)), 1),
		'end',
		''
	].join('\n');
}
