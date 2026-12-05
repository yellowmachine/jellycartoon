import { describe, expect, test } from 'bun:test';
import {
	plugSaid,
	ruleSaid,
	simpleOf,
	specOf as specOfNodes,
	treeLines,
	windowOf,
	type RuleSpec,
	type TranslatedAct,
	type TranslatedCondition,
	type TranslatedNode,
	type TranslatedRule
} from './rules.ts';

const none = { what: 'ninguno', hours: 0, threshold: null, where: 'casa' };

/** A rule's answer the old way (#710): its conditions and one action, at the top. */
type Said = Partial<TranslatedRule> &
	Partial<TranslatedAct> & { conditions?: TranslatedCondition[] };

const emptyAct: TranslatedAct = {
	then: 'avisar',
	deduce: { text: '', days: 0 },
	timer: { minutes: 0, label: '' },
	notice: { to: 'yo', people: [], text: '', level: 'normal' },
	say: false
};

/**
 * What the AI answers for a rule (#331), checked before it is kept: given the old way, made its
 * steps (a «si» with its conditions, then a «haz»; with none, the «haz» alone).
 */
const answer = (over: Said = {}): TranslatedRule & Said => {
	const said = {
		possible: true,
		why_not: null,
		understood: 'Cuando empiece algo con «padres», si estás de viaje, te avisaré.',
		when: {
			kind: 'agenda',
			words: ['padres'],
			minutes_before: 0,
			minutes_after: 0,
			time: null,
			weather: none
		},
		conditions: [{ kind: 'de_viaje', words: [], negate: false, weather: none }],
		then: 'avisar',
		deduce: { text: '', days: 0 },
		timer: { minutes: 0, label: '' },
		notice: { to: 'yo', people: [], text: 'Recuérdales lo de las plantas', level: 'normal' },
		once: false,
		say: false,
		...over
	};
	const step = { said: '', yes: null, no: null, next: null };
	const does: TranslatedNode = {
		...step,
		id: 'haz',
		kind: 'haz',
		conditions: [],
		then: said.then,
		deduce: said.deduce,
		timer: said.timer,
		plug_switch: said.plug_switch,
		expense: said.expense,
		notice: said.notice,
		say: said.say
	};
	const nodes: TranslatedNode[] =
		over.nodes ??
		(said.conditions.length
			? [
					{ ...emptyAct, ...step, id: 'si', kind: 'si', conditions: said.conditions, yes: 'haz' },
					does
				]
			: [does]);
	return { ...said, nodes };
};

/** A simple one back the old way, to compare it as before #710: its conditions and its action. */
const flat = (made: ReturnType<typeof specOfNodes>) => {
	if (!('spec' in made)) return made;
	const simple = simpleOf(made.spec);
	if (!simple) return made;
	const { nodes: _, ...rest } = made.spec;
	return { spec: { ...rest, conditions: simple.conditions, ...simple.act } as RuleSpec };
};
const specOf = (...args: Parameters<typeof specOfNodes>) => flat(specOfNodes(...args));

const family = [{ userId: 'u-ana', name: 'Ana María' }];
const resolve = (name: string) =>
	family.find((p) => p.name.toLowerCase().startsWith(name.toLowerCase())) ?? null;

describe('specOf', () => {
	test('al anochecer (#666): before sunset at most 6 hours, no time of its own', () => {
		const at = (minutes: number) =>
			specOf(
				answer({
					when: { ...answer().when, kind: 'anochecer', words: [], minutes_before: minutes }
				}),
				resolve
			);
		expect(at(60)).toMatchObject({
			spec: { when: { kind: 'anochecer', minutesBefore: 60, time: null } }
		});
		expect(at(600)).toMatchObject({ spec: { when: { minutesBefore: 360 } } });
	});

	test('a rule the server can check', () => {
		const made = specOf(answer(), resolve);
		expect(made).toEqual({
			spec: {
				when: { kind: 'agenda', words: ['padres'], minutesBefore: 0, time: null },
				conditions: [{ kind: 'de_viaje', words: [], negate: false }],
				then: 'avisar',
				deduce: null,
				timer: null,
				notice: {
					to: 'yo',
					userIds: [],
					names: [],
					text: 'Recuérdales lo de las plantas',
					level: 'normal'
				},
				once: false,
				say: false
			}
		});
	});

	test('an expense, only for an event done, with how much and where (#600)', () => {
		const when = { ...answer().when, kind: 'cita_hecha', words: ['peluquería'] };
		const expense = { amount: 10, store: 'Peluquería', category: 'Otros' };
		const made = (over: Said) =>
			specOf(answer({ when, conditions: [], then: 'gasto', expense, say: true, ...over }), resolve);
		expect(made({})).toMatchObject({
			spec: {
				when: { kind: 'cita_hecha', words: ['peluquería'] },
				then: 'gasto',
				expense: { total: 1000, store: 'Peluquería', category: 'Otros' },
				say: false
			}
		});
		expect(made({ expense: { ...expense, category: 'Pelo' } })).toMatchObject({
			spec: { expense: { category: 'Otros' } }
		});
		expect(made({ expense: { ...expense, amount: 0 } })).toEqual({
			problem: 'Falta de cuánto es el gasto.'
		});
		expect(made({ when: answer().when })).toHaveProperty('problem');
	});

	test('music home (#700): arriving home, without a notice nor a voice', () => {
		const when = { ...answer().when, kind: 'lugar', words: ['casa'], place: 'llega' };
		const made = specOf(
			answer({
				when,
				conditions: [],
				then: 'musica',
				notice: { to: 'yo', people: [], text: '', level: 'normal' },
				say: true
			}),
			resolve
		);
		expect(made).toMatchObject({
			spec: { when: { kind: 'lugar', place: 'llega' }, then: 'musica', say: false }
		});
	});

	test('people become their accounts; one not in the family, said', () => {
		const to = (people: string[]) =>
			specOf(
				answer({ notice: { to: 'personas', people, text: 'Hola', level: 'normal' } }),
				resolve
			);
		expect(to(['Ana'])).toMatchObject({
			spec: { notice: { userIds: ['u-ana'], names: ['Ana María'] } }
		});
		expect(to(['Pepe'])).toEqual({
			problem: 'No hay nadie con cuenta llamado Pepe en la familia.'
		});
		expect(to([])).toEqual({ problem: 'Falta a quién avisar.' });
	});

	test('what it cannot check, with why', () => {
		expect(specOf(answer({ possible: false, why_not: 'Aún no sé del tiempo.' }), resolve)).toEqual({
			problem: 'Aún no sé del tiempo.'
		});
		expect(
			specOf(
				answer({
					when: {
						kind: 'cada_dia',
						words: [],
						minutes_before: 0,
						minutes_after: 0,
						time: '25:00',
						weather: none
					}
				}),
				resolve
			)
		).toEqual({ problem: 'Falta a qué hora mirarla.' });
		expect(
			specOf(
				answer({
					when: {
						kind: 'luna_llena',
						words: [],
						minutes_before: 0,
						minutes_after: 0,
						time: null,
						weather: none
					}
				}),
				resolve
			)
		).toEqual({ problem: 'No he entendido cuándo mirarla.' });
	});

	test('unknown conditions left out, and minutes kept within a week', () => {
		const made = specOf(
			answer({
				when: {
					kind: 'agenda',
					words: ['padres'],
					minutes_before: 99_999,
					minutes_after: 0,
					time: null,
					weather: none
				},
				conditions: [
					{ kind: 'llueve', words: [], negate: false, weather: none },
					{ kind: 'nevera', words: ['leche'], negate: true, weather: none }
				]
			}),
			resolve
		);
		expect(made).toMatchObject({
			spec: {
				when: { minutesBefore: 7 * 24 * 60 },
				conditions: [{ kind: 'nevera', words: ['leche'], negate: true }]
			}
		});
	});

	test('the weather (phase 3): its own thresholds when none is said, and a condition without one left out', () => {
		const made = specOf(
			answer({
				when: {
					kind: 'tiempo',
					words: [],
					minutes_before: 0,
					minutes_after: 0,
					time: null,
					weather: { what: 'lluvia', hours: 3, threshold: null, where: 'donde_este' }
				},
				conditions: [
					{ kind: 'tiempo', words: [], negate: false, weather: none },
					{
						kind: 'tiempo',
						words: [],
						negate: false,
						weather: { what: 'helada', hours: 500, threshold: -2, where: 'casa' }
					}
				]
			}),
			resolve
		);
		expect(made).toMatchObject({
			spec: {
				when: {
					kind: 'tiempo',
					weather: { what: 'lluvia', hours: 3, threshold: 60, where: 'donde_este' }
				},
				conditions: [
					{ kind: 'tiempo', weather: { what: 'helada', hours: 72, threshold: -2, where: 'casa' } }
				]
			}
		});
		expect(
			specOf(
				answer({
					when: {
						kind: 'tiempo',
						words: [],
						minutes_before: 0,
						minutes_after: 0,
						time: null,
						weather: none
					}
				}),
				resolve
			)
		).toEqual({ problem: 'Falta qué tiempo esperar.' });
	});

	test('a dose not marked: half an hour after, unless said', () => {
		const dose = (minutes_after: number) =>
			specOf(
				answer({
					when: {
						kind: 'toma_sin_marcar',
						words: ['Papá'],
						minutes_before: 0,
						minutes_after,
						time: null,
						weather: none
					}
				}),
				resolve
			);
		expect(dose(0)).toMatchObject({
			spec: { when: { kind: 'toma_sin_marcar', words: ['Papá'], minutesAfter: 30 } }
		});
		expect(dose(45)).toMatchObject({ spec: { when: { minutesAfter: 45 } } });
	});

	test('a place (#593): arriving or leaving; without saying, arriving', () => {
		const place = (moment: string) =>
			specOf(
				answer({
					when: {
						kind: 'lugar',
						words: ['casa'],
						minutes_before: 0,
						minutes_after: 0,
						time: null,
						weather: none,
						place: moment
					}
				}),
				resolve
			);
		expect(place('sale')).toMatchObject({
			spec: { when: { kind: 'lugar', words: ['casa'], place: 'sale' } }
		});
		expect(place('llega')).toMatchObject({ spec: { when: { place: 'llega' } } });
		expect(place('ninguno')).toMatchObject({ spec: { when: { place: 'llega' } } });
		expect('place' in (specOf(answer(), resolve) as { spec: { when: object } }).spec.when).toBe(
			false
		);
	});

	test('a plug (#528): when it starts or ends; without saying, when it ends', () => {
		const plug = (moment: string) =>
			specOf(
				answer({
					when: {
						kind: 'enchufe',
						words: ['lavadora'],
						minutes_before: 0,
						minutes_after: 0,
						time: null,
						weather: none,
						plug: moment
					}
				}),
				resolve
			);
		expect(plug('empieza')).toMatchObject({
			spec: { when: { kind: 'enchufe', words: ['lavadora'], plug: 'empieza' } }
		});
		expect(plug('termina')).toMatchObject({ spec: { when: { plug: 'termina' } } });
		expect(plug('ninguno')).toMatchObject({ spec: { when: { plug: 'termina' } } });
		// Another «when» has no plug moment.
		expect('plug' in (specOf(answer(), resolve) as { spec: { when: object } }).spec.when).toBe(
			false
		);
	});

	test('a rule that deduces (phase 4): what, until when, and no notice needed', () => {
		const made = specOf(
			answer({
				when: {
					kind: 'dicho',
					words: ['lavadora'],
					minutes_before: 0,
					minutes_after: 0,
					time: null,
					weather: none
				},
				conditions: [],
				then: 'deducir',
				deduce: { text: 'Hay ropa tendida', days: 0 },
				notice: { to: 'yo', people: [], text: '', level: 'normal' }
			}),
			resolve
		);
		expect(made).toMatchObject({
			spec: {
				when: { kind: 'dicho', words: ['lavadora'] },
				then: 'deducir',
				deduce: { text: 'Hay ropa tendida', days: 0 }
			}
		});
		expect(specOf(answer({ then: 'deducir', deduce: { text: ' ', days: 0 } }), resolve)).toEqual({
			problem: 'Falta qué deducir.'
		});
		expect(
			specOf(answer({ then: 'deducir', deduce: { text: 'Algo', days: 999 } }), resolve)
		).toMatchObject({ spec: { deduce: { days: 30 } } });
	});

	test('a rule that starts a timer in the house: how long, what for, never said out loud too', () => {
		const made = specOf(
			answer({
				when: {
					kind: 'compra',
					words: ['bebida'],
					minutes_before: 0,
					minutes_after: 0,
					time: null,
					weather: none
				},
				conditions: [],
				then: 'temporizador',
				timer: { minutes: 60, label: ' Sacar las bebidas del congelador ' },
				notice: { to: 'yo', people: [], text: '', level: 'normal' },
				say: true
			}),
			resolve
		);
		expect(made).toMatchObject({
			spec: {
				when: { kind: 'compra', words: ['bebida'] },
				then: 'temporizador',
				timer: { minutes: 60, label: 'Sacar las bebidas del congelador' },
				deduce: null,
				say: false
			}
		});
		const timer = (minutes: number, label: string) =>
			specOf(answer({ then: 'temporizador', timer: { minutes, label } }), resolve);
		expect(timer(0, 'Algo')).toEqual({
			problem: 'Falta cuánto tiene que durar el temporizador.'
		});
		expect(timer(30, ' ')).toEqual({ problem: 'Falta para qué es el temporizador.' });
		expect(timer(5000, 'Algo')).toMatchObject({ spec: { timer: { minutes: 1440 } } });
	});

	test('a sensor’s temperature (#557): «la casa» or a room by its name; one there is not, said', () => {
		const sensors = [
			{ id: 's1', name: 'Salón' },
			{ id: 's2', name: 'Dormitorio' }
		];
		const cold = (temperature: { sensor: string; compare: string; degrees: number }) =>
			specOf(
				answer({
					conditions: [
						{ kind: 'temperatura', words: [], negate: false, weather: none, temperature }
					]
				}),
				resolve,
				{ sensors }
			);
		expect(cold({ sensor: 'casa', compare: 'menos_de', degrees: 15 })).toMatchObject({
			spec: {
				conditions: [
					{
						kind: 'temperatura',
						temperature: { sensorId: null, name: null, below: true, degrees: 15 }
					}
				]
			}
		});
		expect(cold({ sensor: 'Dormitorio', compare: 'mas_de', degrees: 25.55 })).toMatchObject({
			spec: {
				conditions: [
					{ temperature: { sensorId: 's2', name: 'Dormitorio', below: false, degrees: 25.6 } }
				]
			}
		});
		expect(cold({ sensor: 'Cocina', compare: 'menos_de', degrees: 15 })).toEqual({
			problem: 'No hay un sensor «Cocina»: los hay «Salón», «Dormitorio».'
		});
		expect(cold({ sensor: 'casa', compare: 'ninguno', degrees: 0 })).toEqual({
			problem: 'Falta qué temperatura esperar.'
		});
		expect(
			specOf(
				answer({
					conditions: [
						{
							kind: 'temperatura',
							words: [],
							negate: false,
							weather: none,
							temperature: { sensor: 'casa', compare: 'menos_de', degrees: 15 }
						}
					]
				}),
				resolve
			)
		).toEqual({ problem: 'La familia no tiene sensores de temperatura en Enchufes.' });
		// Another condition keeps no temperature.
		expect(specOf(answer(), resolve, { sensors })).toMatchObject({
			spec: { conditions: [{ kind: 'de_viaje' }] }
		});
	});

	test('a span of time (#708): times and known days; nothing said, none', () => {
		expect(windowOf({ from: '22:00', to: '07:00', days: ['viernes', 'lunes', 'x'] })).toEqual({
			from: '22:00',
			to: '07:00',
			days: ['lunes', 'viernes']
		});
		expect(windowOf({ from: '25:00', to: null, days: [] })).toBeNull();
		expect(windowOf({ from: '08:00', to: '08:00', days: [] })).toBeNull();
		expect(
			windowOf({
				from: null,
				to: '08:00',
				days: ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']
			})
		).toEqual({ from: null, to: '08:00', days: [] });
		const spanned = specOf(
			answer({
				conditions: [
					{
						kind: 'franja',
						words: [],
						negate: true,
						weather: none,
						window: { from: null, to: null, days: [] }
					}
				]
			}),
			resolve
		);
		// Saying nothing, its «si» has nothing to look at: not a rule that always does it.
		expect(spanned).toEqual({ problem: 'No he entendido qué mirar antes de hacerlo.' });
	});

	test('something sounding at home (#708): what it says, or anything', () => {
		const sounding = (said: string) =>
			specOf(
				answer({
					conditions: [
						{ kind: 'casa_suena', words: [], negate: true, weather: none, sounding: said }
					]
				}),
				resolve
			);
		expect(sounding('tele')).toMatchObject({
			spec: { conditions: [{ kind: 'casa_suena', negate: true, sounding: 'tele' }] }
		});
		expect(sounding('ninguno')).toMatchObject({
			spec: { conditions: [{ kind: 'casa_suena', sounding: 'cualquiera' }] }
		});
		// Another condition keeps none.
		const other = specOf(answer(), resolve);
		expect('spec' in other && other.spec.conditions?.[0]).not.toHaveProperty('sounding');
	});

	test('an errand (#557): one day at one time, once, switching a plug of the family by its name', () => {
		const plugs = [
			{ id: 'p1', name: 'Termo' },
			{ id: 'p2', name: 'Tele del salón' }
		];
		const now = { day: '2026-11-20', time: '18:00' };
		const errand = (over: Said = {}) =>
			specOf(
				answer({
					when: {
						kind: 'en_fecha',
						words: [],
						minutes_before: 0,
						minutes_after: 0,
						time: '09:00',
						day: '2026-11-21',
						weather: none
					},
					conditions: [],
					then: 'enchufe',
					plug_switch: { plug: 'Termo', on: true, minutes: 60 },
					notice: { to: 'yo', people: [], text: '', level: 'normal' },
					once: false,
					say: true,
					...over
				}),
				resolve,
				{ plugs, now }
			);
		expect(errand()).toMatchObject({
			spec: {
				when: { kind: 'en_fecha', day: '2026-11-21', time: '09:00' },
				then: 'enchufe',
				plug: { plugId: 'p1', name: 'Termo', on: true, minutes: 60 },
				timer: null,
				once: true,
				say: false
			}
		});
		// Off, and for no while: it stays so.
		expect(
			errand({ plug_switch: { plug: 'Tele del salón', on: false, minutes: 0 } })
		).toMatchObject({ spec: { plug: { plugId: 'p2', on: false, minutes: null } } });
		expect(errand({ plug_switch: { plug: 'Estufa', on: true, minutes: 30 } })).toEqual({
			problem: 'No hay un enchufe «Estufa»: los hay «Termo», «Tele del salón».'
		});
		expect(errand({ plug_switch: { plug: 'Termo', on: true, minutes: 300 } })).toEqual({
			problem: 'Un enchufe se programa como mucho 4 horas.'
		});
		const at = (day: string | null, time: string | null) =>
			errand({
				when: {
					kind: 'en_fecha',
					words: [],
					minutes_before: 0,
					minutes_after: 0,
					time,
					day,
					weather: none
				}
			});
		expect(at('2026-11-20', '17:59')).toEqual({
			problem: 'Las 17:59 del 2026-11-20 ya han pasado.'
		});
		expect(at('2026-11-20', '18:00')).toMatchObject({ spec: { when: { day: '2026-11-20' } } });
		expect(at('2026-02-30', '09:00')).toEqual({ problem: 'Falta qué día.' });
		expect(at('2026-11-21', null)).toEqual({ problem: 'Falta a qué hora mirarla.' });
		// Without plugs, said so; and a day only in «en_fecha».
		expect(specOf(answer({ then: 'enchufe' }), resolve)).toEqual({
			problem: 'La familia no tiene enchufes en Enchufes.'
		});
		expect(specOf(answer(), resolve)).toMatchObject({ spec: { when: { kind: 'agenda' } } });
		expect('day' in (specOf(answer(), resolve) as { spec: { when: object } }).spec.when).toBe(
			false
		);
	});
});

describe('ruleSaid', () => {
	test('an errand with its day and time first (#557, phase 3); another rule as understood', () => {
		const when = {
			kind: 'en_fecha' as const,
			words: [],
			minutesBefore: 0,
			time: '09:00',
			day: '2026-11-21'
		};
		expect(
			ruleSaid({ understood: 'Si en casa hay frío, encenderé «Termo».', spec: { when } })
		).toBe('El sábado 21 a las 09:00: si en casa hay frío, encenderé «Termo».');
		expect(
			ruleSaid({
				understood: 'Cada día a las 9, avisaré.',
				spec: { when: { ...when, kind: 'cada_dia' } }
			})
		).toBe('Cada día a las 9, avisaré.');
	});
});

describe('a plug’s pause (#557)', () => {
	test('understood: put or taken off, no while; said in each tense', () => {
		const made = (pause: string, minutes = 0) =>
			specOf(
				answer({
					when: {
						kind: 'en_fecha',
						words: [],
						minutes_before: 0,
						minutes_after: 0,
						time: '08:00',
						day: '2026-11-23',
						weather: none
					},
					conditions: [],
					then: 'enchufe',
					plug_switch: { plug: 'Termo', on: false, minutes, pause },
					notice: { to: 'yo', people: [], text: '', level: 'normal' }
				}),
				resolve,
				{ plugs: [{ id: 'p1', name: 'Termo' }] }
			);
		expect(made('poner', 90)).toMatchObject({
			spec: { plug: { plugId: 'p1', on: false, minutes: null, pause: true } }
		});
		expect(made('quitar')).toMatchObject({ spec: { plug: { pause: false } } });
		const switched = made('ninguno', 60) as { spec: { plug: object } };
		expect('pause' in switched.spec.plug).toBe(false);

		const p = { plugId: 'p1', name: 'Termo', on: true, minutes: 60 };
		expect(plugSaid(p, 'haria')).toBe('encendería «Termo» 1 hora');
		expect(plugSaid({ ...p, on: false, minutes: null }, 'hecho')).toBe('apagado «Termo»');
		expect(plugSaid({ ...p, pause: true }, 'hara')).toBe('pondrá en pausa «Termo»');
		expect(plugSaid({ ...p, pause: false }, 'hecho')).toBe('quitado la pausa de «Termo»');
		expect(plugSaid({ ...p, pause: false }, 'hacer')).toBe('quitar la pausa de «Termo»');
	});
});

describe('a rule as a tree (#710)', () => {
	const plugs = [{ id: 'p1', name: 'Lámpara salón' }];
	const act = (over: Partial<TranslatedAct> = {}): TranslatedAct => ({ ...emptyAct, ...over });
	const si = (id: string, said: string, kind: string, yes: string | null, no: string | null) => ({
		...emptyAct,
		id,
		kind: 'si',
		said,
		conditions: [
			{
				kind,
				words: [],
				negate: kind === 'casa_suena',
				weather: none,
				sounding: kind === 'casa_suena' ? 'cualquiera' : 'ninguno'
			}
		],
		yes,
		no,
		next: null
	});
	const haz = (id: string, said: string, a: TranslatedAct, next: string | null) => ({
		...a,
		id,
		kind: 'haz',
		said,
		conditions: [],
		yes: null,
		no: null,
		next
	});
	/** «Cuando llegue a casa, si no suena nada sigue con mi música; si suena algo, avísame; y si ya es de noche, enciende la lámpara media hora». */
	const home: TranslatedNode[] = [
		si('p1', 'si no suena nada en casa', 'casa_suena', 'p2', 'p3'),
		haz('p2', 'sigo con tu música en toda la casa', act({ then: 'musica' }), 'p4'),
		haz(
			'p3',
			'te aviso: ya hay algo puesto en casa',
			act({ notice: { to: 'yo', people: [], text: 'Ya hay algo puesto', level: 'normal' } }),
			'p4'
		),
		si('p4', 'si ya es de noche', 'de_noche', 'p5', null),
		haz(
			'p5',
			'enciendo «Lámpara salón» 30 min',
			act({ then: 'enchufe', plug_switch: { plug: 'Lámpara salón', on: true, minutes: 30 } }),
			null
		)
	];
	const tree = (nodes: TranslatedNode[]) =>
		specOfNodes(
			answer({
				when: { ...answer().when, kind: 'lugar', words: ['casa'], place: 'llega' },
				nodes
			}),
			resolve,
			{ plugs }
		);

	test('its steps kept as said, each with its action or its conditions', () => {
		const made = tree(home);
		if (!('spec' in made)) throw new Error(made.problem);
		expect(made.spec.nodes).toMatchObject([
			{ id: 'p1', if: [{ kind: 'casa_suena', negate: true }], then: 'p2', else: 'p3' },
			{ id: 'p2', do: { then: 'musica' }, next: 'p4' },
			{ id: 'p3', do: { then: 'avisar', notice: { text: 'Ya hay algo puesto' } }, next: 'p4' },
			{ id: 'p4', if: [{ kind: 'de_noche' }], then: 'p5', else: null },
			{ id: 'p5', do: { then: 'enchufe', plug: { plugId: 'p1', minutes: 30 } }, next: null }
		]);
		expect(simpleOf(made.spec)).toBeNull();
	});

	test('its card: «Si…:», what it does, «Si no:», and «Después:» where both sides meet', () => {
		const made = tree(home);
		if (!('spec' in made)) throw new Error(made.problem);
		expect(treeLines(made.spec)).toEqual([
			{ depth: 0, text: 'Si no suena nada en casa:' },
			{ depth: 1, text: '→ Sigo con tu música en toda la casa' },
			{ depth: 0, text: 'Si no:' },
			{ depth: 1, text: '→ Te aviso: ya hay algo puesto en casa' },
			{ depth: 0, text: 'Después:' },
			{ depth: 0, text: 'Si ya es de noche:' },
			{ depth: 1, text: '→ Enciendo «Lámpara salón» 30 min' }
		]);
		// One of before, or as before: its sentence says it all.
		const plain = specOfNodes(answer(), resolve);
		expect('spec' in plain && treeLines(plain.spec)).toEqual([]);
	});

	test('what it never reaches, left out; a loop, too many, or nothing to do: why not', () => {
		const lost = tree([
			...home,
			haz('p9', 'nunca', act({ notice: { ...emptyAct.notice, text: 'x' } }), null)
		]);
		expect('spec' in lost && lost.spec.nodes!.map((n) => n.id)).toEqual([
			'p1',
			'p2',
			'p3',
			'p4',
			'p5'
		]);
		// A place it does not have: the end.
		const gone = tree([si('p1', 'si es de noche', 'de_noche', 'p7', null)]);
		expect(gone).toEqual({ problem: 'No he entendido qué hacer.' });
		const loop = tree([
			si('p1', 'si es de noche', 'de_noche', 'p2', null),
			haz('p2', 'aviso', act({ notice: { ...emptyAct.notice, text: 'x' } }), 'p1')
		]);
		expect(loop).toEqual({ problem: 'Los pasos de la regla dan vueltas sin acabar.' });
		const many = tree(
			Array.from({ length: 5 }, (_, i) =>
				haz(
					`p${i}`,
					'aviso',
					act({ notice: { ...emptyAct.notice, text: 'x' } }),
					i < 4 ? `p${i + 1}` : null
				)
			)
		);
		expect(many).toEqual({ problem: 'Demasiadas cosas que hacer en una regla: como mucho 4.' });
		expect(tree([])).toEqual({ problem: 'No he entendido qué hacer.' });
		// A step's own problem, said: a plug there is not.
		const plug = tree([
			haz(
				'p1',
				'enciendo',
				act({ then: 'enchufe', plug_switch: { plug: 'Estufa', on: true, minutes: 0 } }),
				null
			)
		]);
		expect(plug).toEqual({ problem: 'No hay un enchufe «Estufa»: los hay «Lámpara salón».' });
	});
});

describe('a step that asks the AI (#710, phase 2)', () => {
	const ask = (over: Partial<TranslatedNode> = {}): TranslatedNode => ({
		...emptyAct,
		id: 'p1',
		kind: 'pregunta',
		said: 'pregunto a la IA si es de médicos',
		conditions: [],
		yes: null,
		no: null,
		next: 'p2',
		question: '¿Es una cita médica?',
		returns: 'si_no',
		choices: [],
		into: 'Médico',
		...over
	});
	const looks = (answer: TranslatedCondition['answer'], negate = false): TranslatedNode => ({
		...emptyAct,
		id: 'p2',
		kind: 'si',
		said: 'si lo es',
		conditions: [{ kind: 'respuesta', words: [], negate, weather: none, answer }],
		yes: 'p3',
		no: null,
		next: null
	});
	const tell: TranslatedNode = {
		...emptyAct,
		notice: { to: 'yo', people: [], text: 'Cita médica', level: 'normal' },
		say: true,
		id: 'p3',
		kind: 'haz',
		said: 'te lo digo en voz alta',
		conditions: [],
		yes: null,
		no: null,
		next: null
	};
	const made = (nodes: TranslatedNode[]) => specOfNodes(answer({ nodes }), resolve);

	test('its question kept, its answer looked at by its name', () => {
		const out = made([ask(), looks({ name: 'medico', compare: 'si', value: '' }), tell]);
		if (!('spec' in out)) throw new Error(out.problem);
		expect(out.spec.nodes).toMatchObject([
			{
				id: 'p1',
				ask: { question: '¿Es una cita médica?', returns: 'si_no', choices: [], into: 'medico' },
				next: 'p2'
			},
			{
				id: 'p2',
				if: [{ kind: 'respuesta', answer: { name: 'medico', compare: 'si', value: null } }]
			},
			{ id: 'p3', do: { say: true } }
		]);
		expect(treeLines(out.spec)[0]).toEqual({
			depth: 0,
			text: '❓ Pregunto a la IA si es de médicos'
		});
	});

	test('a number or a choice, compared as it is; what does not fit, why not', () => {
		const n = made([
			ask({ returns: 'numero', into: 'dias' }),
			looks({ name: 'dias', compare: 'menos_de', value: '3,5' }),
			tell
		]);
		expect('spec' in n && n.spec.nodes![1]).toMatchObject({
			if: [{ answer: { compare: 'menos_de', value: 3.5 } }]
		});
		const c = made([
			ask({ returns: 'opcion', choices: ['trabajo', 'casa', 'trabajo'], into: 'tipo' }),
			looks({ name: 'tipo', compare: 'es', value: 'Trabajo' }),
			tell
		]);
		expect('spec' in c && c.spec.nodes![0]).toMatchObject({
			ask: { choices: ['trabajo', 'casa'] }
		});
		expect('spec' in c && c.spec.nodes![1]).toMatchObject({
			if: [{ answer: { value: 'trabajo' } }]
		});
		// A choice it does not have, or a name nobody asked: its «si» has nothing left to look at.
		const bad = made([
			ask({ returns: 'opcion', choices: ['a', 'b'], into: 'tipo' }),
			looks({ name: 'tipo', compare: 'es', value: 'c' }),
			tell
		]);
		expect(bad).toEqual({ problem: 'No he entendido qué mirar antes de hacerlo.' });
		expect(made([ask(), looks({ name: 'otro', compare: 'si', value: '' }), tell])).toHaveProperty(
			'problem'
		);
		// One choice is no choice; no question, none.
		expect(made([ask({ returns: 'opcion', choices: ['a'] }), tell])).toEqual({
			problem: 'No he entendido qué preguntar a la IA.'
		});
		expect(made([ask({ question: ' ' }), tell])).toEqual({
			problem: 'No he entendido qué preguntar a la IA.'
		});
		// Three questions: too many.
		const three = made([
			ask({ id: 'p1', next: 'q2', into: 'a' }),
			ask({ id: 'q2', next: 'q3', into: 'b' }),
			ask({ id: 'q3', next: 'p3', into: 'c' }),
			tell
		]);
		expect(three).toEqual({ problem: 'Demasiadas preguntas a la IA en una regla: como mucho 2.' });
	});
});
