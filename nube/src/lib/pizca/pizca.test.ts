import { describe, expect, test } from 'bun:test';
import { RULE_TEMPLATES } from '#lib/rule-templates.ts';
import {
	isAsk,
	isDo,
	isExpand,
	isTry,
	nodesOf,
	type RuleNode,
	type RuleNotice,
	type RuleSpec
} from '#lib/rules.ts';
import { parseRule, PizcaError } from './parse.ts';
import { printRule } from './print.ts';

/** Pizca (#711, phase 0): a rule's tree written as text and read back, the same. */

const notice = (text = ''): RuleNotice => ({
	to: 'yo',
	userIds: [],
	names: [],
	text,
	level: 'normal'
});
const when = (over: Partial<RuleSpec['when']> = {}): RuleSpec['when'] => ({
	kind: 'lugar',
	words: ['casa'],
	minutesBefore: 0,
	time: null,
	place: 'llega',
	...over
});

/** A tree as what it does, without its ids: two trees that do the same, equal. */
function unfold(nodes: RuleNode[], id: string | null = nodes[0]?.id ?? null): unknown {
	const n = nodes.find((x) => x.id === id);
	if (!n) return null;
	// Of before, its unused ones as null (`plug: null`): the same as none.
	const done = Object.fromEntries(
		Object.entries(isDo(n) ? n.do : {}).filter(([, v]) => v !== null)
	);
	if (isDo(n)) return { do: done, said: n.said, next: unfold(nodes, n.next) };
	if (isAsk(n)) return { ask: n.ask, said: n.said, next: unfold(nodes, n.next) };
	if (isExpand(n)) return { expand: n.expand, said: n.said, next: unfold(nodes, n.next) };
	if (isTry(n)) {
		const { body, rescue, ...t } = n.try;
		return {
			try: t,
			said: n.said,
			body: unfold(nodes, body),
			rescue: unfold(nodes, rescue),
			next: unfold(nodes, n.next)
		};
	}
	return { if: n.if, said: n.said, then: unfold(nodes, n.then), else: unfold(nodes, n.else) };
}

const back = (spec: RuleSpec) => parseRule(printRule(spec));

/** «Cuando llegue a casa, si no suena nada sigue con mi música; si suena algo, avísame; y si ya es de noche, enciende la lámpara media hora». */
const home: RuleSpec = {
	when: when(),
	once: false,
	nodes: [
		{
			id: 'p1',
			said: 'si no suena nada en casa',
			if: [{ kind: 'casa_suena', words: [], negate: true, sounding: 'cualquiera' }],
			then: 'p2',
			else: 'p3'
		},
		{
			id: 'p2',
			said: 'sigo con tu música en toda la casa',
			do: { then: 'musica', notice: notice() },
			next: 'p4'
		},
		{
			id: 'p3',
			said: 'te aviso: ya hay algo puesto',
			do: { then: 'avisar', notice: notice('Ya hay algo puesto') },
			next: 'p4'
		},
		{
			id: 'p4',
			said: 'si ya es de noche',
			if: [{ kind: 'de_noche', words: [], negate: false }],
			then: 'p5',
			else: null
		},
		{
			id: 'p5',
			said: 'enciendo «Lámpara salón» 30 min',
			do: {
				then: 'enchufe',
				plug: { plugId: 'p1', name: 'Lámpara salón', on: true, minutes: 30 },
				notice: notice()
			},
			next: null
		}
	]
};

const HOME_TEXT = `rule do
  on place("casa", moment: :arrive)
  if not home_playing(:any), said: "si no suena nada en casa"
    music_home(said: "sigo con tu música en toda la casa")
  else
    notify("Ya hay algo puesto", said: "te aviso: ya hay algo puesto")
  end
  if night, said: "si ya es de noche"
    switch_plug(plug_id: "p1", name: "Lámpara salón", on: true, minutes: 30, said: "enciendo «Lámpara salón» 30 min")
  end
end
`;

describe('written and read back', () => {
	test('the example of #710: both sides meet again, after the «end»', () => {
		expect(printRule(home)).toBe(HOME_TEXT);
		expect(parseRule(HOME_TEXT)).toEqual({ when: home.when, nodes: home.nodes!, once: false });
	});

	test('a question to the AI and its answer, bare: `medico`, `dias > 3`, `tipo == "…"`', () => {
		const spec: RuleSpec = {
			when: when({ kind: 'agenda', words: [], place: undefined, minutesBefore: 30 }),
			once: true,
			nodes: [
				{
					id: 'p1',
					said: '',
					ask: { question: '¿Es una cita médica?', returns: 'si_no', choices: [], into: 'medico' },
					next: 'p2'
				},
				{
					id: 'p2',
					said: '',
					ask: {
						question: '¿De qué es?',
						returns: 'opcion',
						choices: ['ojos', 'dientes'],
						into: 'tipo'
					},
					next: 'p3'
				},
				{
					id: 'p3',
					said: '',
					if: [
						{
							kind: 'respuesta',
							words: [],
							negate: false,
							answer: { name: 'medico', compare: 'si', value: null }
						},
						{
							kind: 'respuesta',
							words: [],
							negate: true,
							answer: { name: 'tipo', compare: 'es', value: 'ojos' }
						}
					],
					then: 'p4',
					else: null
				},
				{
					id: 'p4',
					said: '',
					do: {
						then: 'avisar',
						notice: { ...notice('Tienes médico'), to: 'casa', level: 'urgente' },
						say: true
					},
					next: null
				}
			]
		};
		const text = printRule(spec);
		expect(text).toContain('medico = ask("¿Es una cita médica?", as: :yes_no)');
		expect(text).toContain('tipo = ask("¿De qué es?", as: :choice, choices: ["ojos", "dientes"])');
		expect(text).toContain('if medico and not tipo == "ojos"');
		expect(text).toContain('notify("Tienes médico", to: :home, level: :urgent, say: true)');
		expect(text).toStartWith('rule once: true do\n  on event_starts(minutes_before: 30)\n');
		expect(back(spec)).toEqual({ ...spec, nodes: spec.nodes!, when: { ...spec.when } });
	});

	test('every ready rule (the templates, each one of before), the same', () => {
		let n = 0;
		for (const t of RULE_TEMPLATES)
			for (const r of t.rules) {
				const read = back(r.spec);
				expect(read.when).toEqual(r.spec.when);
				expect(read.once).toBe(r.spec.once);
				expect(unfold(read.nodes)).toEqual(unfold(nodesOf(r.spec)));
				n++;
			}
		expect(n).toBeGreaterThan(10);
	});

	test('a step reached from two places that are not one «si»: written twice, does the same', () => {
		const tell = (id: string, text: string, next: string | null): RuleNode => ({
			id,
			said: '',
			do: { then: 'avisar', notice: notice(text) },
			next
		});
		const night = { kind: 'de_noche' as const, words: [], negate: false };
		const away = { kind: 'de_viaje' as const, words: [], negate: false };
		const tangled: RuleSpec = {
			when: when(),
			once: false,
			// p1 si → p2 (si → p4 | p3) | p4; p3 → p5; p4 → p5: p4 from both p1 and p2's sides.
			nodes: [
				{ id: 'p1', said: '', if: [night], then: 'p2', else: 'p4' },
				{ id: 'p2', said: '', if: [away], then: 'p4', else: 'p3' },
				tell('p3', 'tres', 'p5'),
				tell('p4', 'cuatro', null),
				tell('p5', 'cinco', null)
			]
		};
		const read = back(tangled);
		expect(unfold(read.nodes)).toEqual(unfold(tangled.nodes!));
		expect(read.nodes.filter((n) => isDo(n) && n.do.notice.text === 'cuatro')).toHaveLength(2);
	});

	test('braces, «then», `elsif`, without brackets, comments: all read the same', () => {
		const braces = `# The one of #710, with braces
rule {
  on place "casa", moment: :arrive
  if not home_playing(:any), said: "si no suena nada en casa" {
    music_home said: "sigo con tu música en toda la casa"
  } else {
    notify "Ya hay algo puesto", said: "te aviso: ya hay algo puesto"
  }
  if night, said: "si ya es de noche" then
    switch_plug(
      plug_id: "p1", name: "Lámpara salón",
      on: true, minutes: 30,
      said: "enciendo «Lámpara salón» 30 min"
    )
  end
}`;
		expect(parseRule(braces)).toEqual(parseRule(HOME_TEXT));
		// A trigger without its `on`, and an `else` with a sentence, as the AI may write them.
		expect(
			parseRule(
				HOME_TEXT.replace('  on place(', '  place(').replace(
					'  else\n',
					'  else, said: "si suena algo"\n'
				)
			)
		).toEqual(parseRule(HOME_TEXT));
		// The comma before a `key:` may be left out, as the AI often does.
		expect(parseRule(HOME_TEXT.replace('"p1", name:', '"p1" name:'))).toEqual(parseRule(HOME_TEXT));
		const chain = `rule do
  on daily(time: "08:00")
  if night
    notify("uno")
  elsif traveling
    notify("dos")
  else
    notify("tres")
  end
end`;
		const read = parseRule(chain);
		expect(unfold(read.nodes)).toMatchObject({
			if: [{ kind: 'de_noche' }],
			else: { if: [{ kind: 'de_viaje' }], else: { do: { notice: { text: 'tres' } } } }
		});
		expect(printRule({ when: read.when, nodes: read.nodes, once: false })).toContain(
			'  elsif traveling\n'
		);
	});

	test("English words, the tree's own: `:rain` is «lluvia», `:monday` «lunes»", () => {
		const read = parseRule(`rule do
  on weather(weather: {what: :frost, hours: 12, threshold: 0, where: :where_they_are})
  if time_window(from: "22:00", to: nil, days: [:monday, :sunday]) and solar(:surplus_today)
    propose_expense(amount: 10, store: "Peluquería", category: :other)
  end
end`);
		expect(read.when).toMatchObject({
			kind: 'tiempo',
			weather: { what: 'helada', where: 'donde_este' }
		});
		expect(read.nodes[0]).toMatchObject({
			if: [
				{ kind: 'franja', window: { days: ['lunes', 'domingo'] } },
				{ kind: 'placas', solar: 'sobra_sol' }
			]
		});
		expect(read.nodes[1]).toMatchObject({
			do: { then: 'gasto', expense: { total: 1000, category: 'Otros' } }
		});
		// The Spanish ones are not Pizca.
		expect(() => parseRule('rule do\n  on cada_dia(time: "08:00")\nend')).toThrow(
			'unknown trigger `cada_dia`'
		);
	});
});

describe('what is not Pizca, said where', () => {
	const why = (text: string) => {
		try {
			parseRule(text);
		} catch (e) {
			if (e instanceof PizcaError) return e.message;
			throw e;
		}
		return null;
	};
	const rule = (body: string) => `rule do\n  on daily(time: "08:00")\n${body}\nend`;

	test('its words and its shape', () => {
		expect(why('rule do\n  on daily(time: "08:00")\n  notify("x")\n')).toBe(
			'line 4, column 1: missing `end`'
		);
		expect(why(rule('  notify("x"'))).toBe('line 4, column 1: expected `,` or `)`, found `end`');
		expect(why(rule('  notify("unterminated)'))).toBe('line 3, column 10: unterminated string');
		expect(why('notify("x")')).toBe('line 1, column 1: a rule starts with `rule`, found `notify`');
		expect(why('rule do\n  notify("x")\nend')).toBe(
			'line 3, column 4: missing `on`: when the rule is checked'
		);
		expect(why(rule('  on daily(time: "09:00")'))).toBe(
			'line 3, column 3: a rule has only one `on`'
		);
		expect(why(rule('  notify("x")\nend\nnotify("y")'))).toBe(
			'line 5, column 1: unexpected `notify` after the end of the rule'
		);
		expect(why(rule('  notify("x") @'))).toBe('line 3, column 15: unexpected character `@`');
	});

	test('only the known effects, conditions and triggers', () => {
		expect(why(rule('  delete_everything("x")'))).toContain('unknown action `delete_everything`');
		expect(why(rule('  if raining\n    notify("x")\n  end'))).toContain(
			'`raining` is neither a condition nor an answer asked before'
		);
		expect(why('rule do\n  on earthquake\nend')).toContain('unknown trigger `earthquake`');
		expect(why(rule('  if night\n    on heard("x")\n  end'))).toContain(
			'`on` goes at the top of the rule, not inside an `if`'
		);
	});

	test('each with its keys, of their kind', () => {
		expect(why(rule('  notify("x", to: :neighbours)'))).toBe(
			'line 3, column 15: `to` cannot be "neighbours"; it is one of :me, :home, :people'
		);
		expect(why(rule('  timer(minutes: 60)'))).toBe('line 3, column 3: `timer` is missing `label`');
		expect(why(rule('  timer(minutes: "an hour", label: "x")'))).toContain(
			'`minutes` cannot be "an hour"'
		);
		expect(why(rule('  music_home(volume: 11)'))).toContain('`music_home` does not take `volume`');
		expect(why(rule('  if weather(what: :rain)\n    notify("x")\n  end'))).toContain(
			'`weather` is missing `hours`'
		);
		expect(why(rule('  if home_playing\n    notify("x")\n  end'))).toContain(
			'`home_playing` needs one of :any, :music, :tv'
		);
		expect(why(rule('  notify()'))).toContain('`notify` needs its text');
	});

	test('a question: its kind, its choices, its name once, and asked before it is looked at', () => {
		expect(why(rule('  x = ask("Yes?")'))).toContain(
			'`ask` needs `as:`, one of :yes_no, :number, :choice'
		);
		expect(why(rule('  x = ask("Which?", as: :choice, choices: ["a"])'))).toContain(
			'`choices` goes only with `as: :choice`, at least two'
		);
		expect(why(rule('  x = ask("Yes?", as: :yes_no)\n  x = ask("Other?", as: :yes_no)'))).toContain(
			'`x` has already been asked'
		);
		expect(why(rule('  if x\n    notify("y")\n  end\n  x = ask("Yes?", as: :yes_no)'))).toContain(
			'`x` is neither a condition nor an answer asked before'
		);
	});
});

test('500 trees at random, joined any way: written and read back, each does the same', () => {
	// A small fixed generator: the same trees each time.
	let seed = 7;
	const rand = (n: number) => {
		seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
		return seed % n;
	};
	const kinds = ['de_noche', 'de_viaje'] as const;
	for (let round = 0; round < 500; round++) {
		const size = 1 + rand(8);
		const ids = Array.from({ length: size }, (_, i) => `n${i}`);
		// Only forward: no loops, as specOf asks.
		const ahead = (i: number) => {
			const k = rand(size - i + 1);
			return k === 0 || i + k >= size ? null : ids[i + k]!;
		};
		const nodes: RuleNode[] = ids.map((id, i) =>
			rand(2)
				? {
						id,
						said: '',
						if: [{ kind: kinds[rand(2)]!, words: [], negate: rand(2) === 1 }],
						then: ahead(i),
						else: ahead(i)
					}
				: { id, said: '', do: { then: 'avisar', notice: notice(`n${i}`) }, next: ahead(i) }
		);
		const spec: RuleSpec = { when: when(), once: false, nodes };
		expect(unfold(back(spec).nodes)).toEqual(unfold(nodes));
	}
});

test("the prompt's own examples (#711, phase 1) are Pizca, and rules", async () => {
	const { PIZCA_SYSTEM } = await import('#lib/server/rule-prompt.ts');
	const { specOf } = await import('#lib/rules.ts');
	const { translatedOf } = await import('./translated.ts');
	const { readRule } = await import('./parse.ts');
	const prompt = PIZCA_SYSTEM('2026-12-05', '10:00', ['Ana'], 'Quien habla es Ana.', [], [], []);
	const examples = [...prompt.matchAll(/→\n(rule[\s\S]*?\nend)/g)].map((m) => m[1]!);
	expect(examples).toHaveLength(6);
	for (const text of examples) {
		const made = specOf(translatedOf(readRule(text)), () => null, {
			plugs: [
				{ id: 'p1', name: 'Lámpara salón' },
				{ id: 'p2', name: 'Termo' }
			],
			rules: [
				{ id: 12, said: 'A las 7 encenderé «Termo» 1 hora' },
				{ id: 15, said: 'Si va a llover, te avisaré de la ropa tendida' }
			]
		});
		expect(made).toHaveProperty('spec');
	}
});

test('other rules paused or resumed (#741, 3b): by their numbers, only those seen, and back', async () => {
	const { specOf, actsOf, actSaid } = await import('#lib/rules.ts');
	const { translatedOf } = await import('./translated.ts');
	const { readRule } = await import('./parse.ts');
	const rules = [
		{ id: 12, said: 'A las 7 encenderé «Termo» 1 hora' },
		{ id: 15, said: 'Si va a llover, te avisaré de la ropa tendida' }
	];
	const text = (ids: string, action = 'pause_rules') =>
		`rule understood: "Al volver de vacaciones…" do\n  on heard("vacaciones")\n  ${action}(ids: ${ids})\nend`;
	const made = specOf(translatedOf(readRule(text('[12, 15]'))), () => null, { rules });
	if ('problem' in made) throw new Error(made.problem);
	const [act] = actsOf(made.spec);
	expect(act).toMatchObject({
		then: 'pausar_reglas',
		rules: { ids: [12, 15], said: rules.map((r) => r.said) },
		say: false
	});
	expect(actSaid(act!, true)).toBe(
		'pausaría «A las 7 encenderé «Termo» 1 hora», «Si va a llover, te avisaré de la ropa tendida»'
	);
	// Printed and read again: the same text, `pause_rules(ids: [12, 15])`.
	const printed = printRule(made.spec);
	expect(printed).toContain('pause_rules(ids: [12, 15]');
	expect(printRule({ ...made.spec, nodes: parseRule(printed).nodes })).toBe(printed);
	expect(
		specOf(translatedOf(readRule(text('[12]', 'resume_rules'))), () => null, { rules })
	).toMatchObject({ spec: { nodes: [{ do: { then: 'reanudar_reglas' } }] } });
	// One not seen, none, or not numbers: refused.
	expect(specOf(translatedOf(readRule(text('[99]'))), () => null, { rules })).toEqual({
		problem: 'No hay ninguna regla con el número 99.'
	});
	expect(() => readRule(text('["termo"]'))).toThrow();
});

test('asked of the AI (#711): what is not Pizca, asked again with where and why; at most twice', async () => {
	const { askPizca } = await import('./ask.ts');
	const answers = ['```ruby\nrule do\n  notify("x")\nend\n```', HOME_TEXT];
	const seen: number[] = [];
	const got = await askPizca(
		async (messages) => {
			seen.push(messages.length);
			return answers.shift()!;
		},
		'sistema',
		'cuando llegue a casa…'
	);
	expect(got).toMatchObject({ attempts: 2, read: { when: home.when } });
	// The second time, its first answer and what was wrong.
	expect(seen).toEqual([2, 4]);
	const never = await askPizca(async () => 'nada de Pizca', 'sistema', 'x');
	expect(never).toEqual({
		problem: 'No la he entendido bien: prueba a decirla de otra forma.',
		why: 'line 1, column 1: a rule starts with `rule`, found `nada`',
		attempts: 3
	});
});

test('`supervised` (#711, phase 2): its actions need a yes; written together, read back the same', async () => {
	const text = `rule do
  on plug("lavadora", cycle: :ends)
  notify("Ha acabado")
  supervised do
    switch_plug(plug_id: "p2", name: "Termo", on: true, minutes: 60)
    notify("Termo encendido")
  end
end
`;
	const read = parseRule(text);
	expect(read.nodes.map((n) => (isDo(n) ? !!n.do.supervised : null))).toEqual([false, true, true]);
	expect(printRule({ when: read.when, nodes: read.nodes, once: false })).toBe(text);
	const { treeLines } = await import('#lib/rules.ts');
	expect(
		treeLines({
			when: read.when,
			once: false,
			nodes: read.nodes.map((n, i) => ({ ...n, said: `paso ${i + 1}` }))
		}).map((l) => l.text)
	).toEqual(['→ Paso 1', '→ ✋ Paso 2', '→ ✋ Paso 3']);
	// Braces too; only actions inside.
	expect(
		parseRule(text.replace('supervised do', 'supervised {').replace('  end\nend', '  }\nend'))
	).toEqual(read);
	expect(() =>
		parseRule(
			text.replace('    notify("Termo encendido")', '    if night\n      notify("x")\n    end')
		)
	).toThrow('`supervised` holds only actions: an `if` or an `ask` goes outside it');
});

test('`expand` (#711, phase 3): written and read back; what the AI writes for it, steps alone', async () => {
	const { readBlock } = await import('./parse.ts');
	const text = `rule do
  on event_starts(minutes_before: 1440)
  expand "¿Hay que preparar algo?", allow: [:notify, :timer], said: "pienso qué preparar"
  notify("Mira la Agenda")
end
`;
	const read = parseRule(text);
	expect(read.nodes[0]).toEqual({
		id: 'p1',
		said: 'pienso qué preparar',
		expand: { prompt: '¿Hay que preparar algo?', allow: ['avisar', 'temporizador'] },
		next: 'p2'
	});
	expect(printRule({ when: read.when, nodes: read.nodes, once: false })).toBe(text);
	expect(() => parseRule(text.replace(':timer', ':fly'))).toThrow(
		'unknown action `fly` in `allow`'
	);

	// What the AI answers when it is reached: ifs, actions, `supervised`; nothing, nothing to do.
	expect(readBlock('# nada')).toEqual([]);
	expect(readBlock('')).toEqual([]);
	const steps = readBlock(
		'if night\n  notify("Coge la linterna")\nend\nsupervised { switch_plug(name: "Termo", on: true) }'
	);
	expect(steps.map((n) => n.id)).toEqual(['p1', 'p2', 'p3']);
	expect(steps[2]).toMatchObject({ do: { then: 'enchufe', supervised: true } });
	expect(() => readBlock('x = ask("¿?", as: :yes_no)')).toThrow('cannot `ask`');
	expect(() => readBlock('expand "otra vez"')).toThrow('cannot `expand` again');
	expect(() => readBlock('on daily(time: "08:00")')).toThrow('`on` goes at the top');
	expect(() => readBlock('rule do\nend')).toThrow('unexpected `rule`');
});

test("an `expand`'s prompt (#711): its example is steps that read", async () => {
	const { PIZCA_EXPAND_SYSTEM } = await import('#lib/server/rule-prompt.ts');
	const { readBlock } = await import('./parse.ts');
	const prompt = PIZCA_EXPAND_SYSTEM(
		'2026-12-05',
		'10:00',
		['Ana'],
		'Quien habla es Ana.',
		[],
		[],
		[]
	);
	const example = prompt.slice(prompt.lastIndexOf('→\n') + 2);
	expect(readBlock(example)).toMatchObject([{ do: { then: 'avisar' } }]);
});

test('`begin … rescue … end` (#711, phase 4): written and read back, and what it may not be', async () => {
	const { specOf } = await import('#lib/rules.ts');
	const { translatedOf } = await import('./translated.ts');
	const text = `rule do
  on daily(time: "07:00")
  begin said: "intento encender el termo"
    switch_plug(plug_id: "p1", name: "Termo", on: true, minutes: 60)
    notify("Termo encendido")
  rescue :offline, :refused, on_failure: :continue
    retry 2, wait: 30
    notify("No he podido encender el termo")
  end
  notify("Buenos días")
end
`;
	const read = parseRule(text);
	expect(read.nodes[0]).toEqual({
		id: 'p1',
		said: 'intento encender el termo',
		try: {
			body: 'p2',
			rescue: 'p4',
			errors: ['desconectado', 'no_deja'],
			retry: 2,
			waitS: 30,
			onFailure: 'seguir'
		},
		next: 'p5'
	});
	// Its steps end there, back to the `begin`.
	expect(read.nodes.map((n) => ('next' in n ? n.next : null))).toEqual([
		'p5',
		'p3',
		null,
		null,
		null
	]);
	expect(printRule({ when: read.when, nodes: read.nodes, once: false })).toBe(text);
	const made = specOf(translatedOf(read), () => null, { plugs: [{ id: 'p1', name: 'Termo' }] });
	expect(made).toHaveProperty('spec');
	if ('spec' in made) {
		// The same `begin` (the actions get their unused fields as null).
		expect(made.spec.nodes![0]).toEqual(read.nodes[0]);
		const { treeLines } = await import('#lib/rules.ts');
		expect(treeLines(made.spec).map((l) => `${'  '.repeat(l.depth)}${l.text}`)).toEqual([
			'🔁 Intento encender el termo:',
			'  → ',
			'  → ',
			'Si falla, tras intentarlo 2 veces más:',
			'  → ',
			'→ '
		]);
	}
	// Plain: any failure, no retry, stops if the rescue fails.
	const plain = parseRule(
		'rule do\n on daily(time: "07:00")\n begin\n notify("x")\n rescue\n end\nend'
	);
	expect(plain.nodes[0]).toMatchObject({
		try: { errors: [], retry: 0, waitS: 0, onFailure: 'parar', rescue: null }
	});

	const wrong = (from: string, to: string) => () => parseRule(text.replace(from, to));
	expect(wrong(':refused', ':broken')).toThrow(
		'`rescue` attends to :ai_failed, :unknown, :offline, :refused'
	);
	expect(wrong('retry 2', 'retry 9')).toThrow('`retry` says how many more times, from 1 to 3');
	expect(wrong('wait: 30', 'wait: 600')).toThrow('`retry` takes only `wait:`');
	expect(wrong('on_failure: :continue', 'on_failure: :maybe')).toThrow(
		'`rescue` takes only `on_failure'
	);
	expect(
		wrong('  rescue :offline, :refused, on_failure: :continue\n    retry 2, wait: 30\n', '')
	).toThrow('a `begin` needs its `rescue`');
	expect(wrong('notify("Buenos días")', 'retry 1')).toThrow('`retry` goes first in a `rescue`');
	expect(wrong('notify("Termo encendido")', 'begin\n notify("x")\n rescue\n end')).toThrow(
		'a `begin` cannot go inside another'
	);
});

test('an `if` at the end of a line and `unless` in a rule (#743): the same tree as the long `if`', () => {
	const long = parseRule(
		'rule do\n  on daily(time: "08:00")\n  if night\n    notify("Hola")\n  end\nend'
	);
	expect(parseRule('rule do\n  on daily(time: "08:00")\n  notify("Hola") if night\nend')).toEqual(
		long
	);
	expect(parseRule('rule do\n  on daily(time: "08:00")\n  notify "Hola" if night\nend')).toEqual(
		long
	);
	const not = parseRule(
		'rule do\n  on daily(time: "08:00")\n  if not night\n    notify("Hola")\n  end\nend'
	);
	expect(
		parseRule('rule do\n  on daily(time: "08:00")\n  notify("Hola") unless night\nend')
	).toEqual(not);
	expect(
		parseRule('rule do\n  on daily(time: "08:00")\n  unless night\n    notify("Hola")\n  end\nend')
	).toEqual(not);
});
