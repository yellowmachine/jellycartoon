import { describe, expect, test } from 'bun:test';
import type { HourAhead } from 'comun/weather.ts';
import { localTime } from 'comun/agenda.ts';
import { sunriseOf, sunsetOf } from 'comun/sun.ts';
import { RULE_TEMPLATES } from '#lib/rule-templates.ts';
import type { RuleSpec } from '#lib/rules.ts';
import {
	boughtWhy,
	fits,
	fittingAll,
	itemsSaid,
	minutesOf,
	momentOf,
	conditionsHold,
	inWindow,
	walk,
	type Rule,
	type SensorNow,
	type World
} from './rule-check.ts';
import { madeUpWeather, NO_IFS, simulate, withIfs, type Deduced, type WhatIf } from './rule-sim.ts';

/**
 * «¿Qué pasaría…?» (#389) in a world made up here: a Wednesday with rain in the afternoon, the
 * grandparents coming at 17:00, Ana's pill at 9:00 not marked; nothing read nor written.
 */
const DAY = '2026-11-04';

const notice = (text: string): RuleSpec['notice'] => ({
	to: 'yo',
	userIds: [],
	names: [],
	text,
	level: 'normal'
});

let ids = 0;
const ruleOf = (
	spec: Partial<RuleSpec> & Pick<RuleSpec, 'when'>,
	extra: Partial<Rule> = {}
): Rule => {
	const id = ++ids;
	return {
		id,
		userId: 'yo',
		said: `regla ${id}`,
		understood: `Regla ${id}`,
		spec: { conditions: [], notice: notice(`aviso ${id}`), once: false, ...spec },
		paused: false,
		lastFiredAt: null,
		lastWhy: null,
		fired: [],
		matches: {},
		...extra
	};
};

const when = (w: Partial<RuleSpec['when']> & Pick<RuleSpec['when'], 'kind'>): RuleSpec['when'] => ({
	words: [],
	minutesBefore: 0,
	time: null,
	...w
});

const hours: HourAhead[] = Array.from({ length: 24 }, (_, h) => ({
	at: `${DAY}T${String(h).padStart(2, '0')}:00`,
	temperature: 15,
	rain: h >= 15 && h <= 18 ? 80 : 5,
	wind: 10,
	code: 3
}));

function worldAt(minute: number, deduced: readonly Deduced[]): World {
	const { day, time } = momentOf(minute);
	return {
		today: day,
		time,
		from: minute,
		to: minute,
		trips: async () => [],
		memories: async (r) => deduced.filter((d) => !d.userId || d.userId === r.userId),
		fridge: async () => ['leche'],
		agenda: async () => [
			{
				eventId: 1,
				title: 'Vienen los abuelos',
				day: DAY,
				lastDay: DAY,
				startTime: '17:00',
				endTime: null,
				people: [],
				repeats: false
			}
		],
		doses: async () => [
			{ time: '09:00', name: 'Pastilla', personId: 'p1', who: 'Ana', taken: false }
		],
		home: async () => ({ lat: 37.6, lon: -2.1 }),
		forecast: async (_lat, _lon, d, t) => hours.filter((h) => h.at >= `${d}T${t.slice(0, 2)}:00`),
		meaning: async () => null
	};
}

const run = (rules: Rule[], from: string, to: string, ifs: Partial<WhatIf> = {}) => {
	const all = { ...NO_IFS, ...ifs };
	return simulate({
		rules,
		from: minutesOf(DAY, from),
		to: minutesOf(DAY, to),
		happens: all.happens && { ...all.happens, ownerId: 'yo' },
		world: (minute, deduced) => withIfs(worldAt(minute, deduced), all, 'yo'),
		tells: async () => ({ how: 'te avisaría' })
	});
};

describe('¿Qué pasaría…?', () => {
	test('by the clock, at its time, and in order', async () => {
		const out = await run(
			[
				ruleOf({ when: when({ kind: 'agenda', words: ['abuelos'], minutesBefore: 60 }) }),
				ruleOf({ when: when({ kind: 'cada_dia', time: '08:30' }) }),
				ruleOf({ when: when({ kind: 'toma_sin_marcar', words: ['Ana'] }) })
			],
			'08:00',
			'23:59'
		);
		expect(out.map((o) => [o.at, o.does])).toEqual([
			['08:30', 'avisa'],
			['09:30', 'avisa'],
			['16:00', 'avisa']
		]);
		expect(out[1]!.said).toContain('la toma de las 09:00 de Ana (Pastilla) sigue sin marcar');
		expect(out[2]!.said).toContain('va a empezar «Vienen los abuelos»');
	});

	test('at sunset where the family lives, or a while before it (#666)', async () => {
		// The process's time zone, as the server: computed, not written here.
		const sunset = localTime(sunsetOf([-2.1, 37.6], DAY)!);
		const hourBefore = momentOf(minutesOf(DAY, sunset) - 60).time;
		const out = await run(
			[
				ruleOf({ when: when({ kind: 'anochecer', minutesBefore: 60 }) }),
				ruleOf({ when: when({ kind: 'anochecer' }) })
			],
			'00:00',
			'23:59'
		);
		expect(out.map((o) => [o.at, o.does, o.said])).toEqual([
			[
				hourBefore,
				'avisa',
				`Te avisaría: «aviso ${ids - 1}». Porque anochece a las ${sunset} y falta 1 hora.`
			],
			[sunset, 'avisa', `Te avisaría: «aviso ${ids}». Porque anochece (${sunset}).`]
		]);
		const [later] = await run(
			[ruleOf({ when: when({ kind: 'anochecer', minutesBefore: 30 }) })],
			'00:00',
			'00:30'
		);
		expect(later!.said).toBe(
			'Entonces no le toca: se mira cada día 30 minutos antes de anochecer.'
		);
	});

	test('out of the span: not its time, said so', async () => {
		const [o] = await run(
			[ruleOf({ when: when({ kind: 'cada_dia', time: '21:00' }) })],
			'08:00',
			'08:59'
		);
		expect(o!.does).toBeNull();
		expect(o!.said).toBe('Entonces no le toca: se mira cada día a las 21:00.');
	});

	test('an errand (#557): that day at its time, switching its plug; another day, not its time', async () => {
		const plug = { plugId: 'p1', name: 'Termo', on: true, minutes: 60 };
		const out = await run(
			[
				ruleOf({
					when: when({ kind: 'en_fecha', day: DAY, time: '09:00' }),
					then: 'enchufe',
					plug,
					once: true
				}),
				ruleOf({
					when: when({ kind: 'en_fecha', day: '2026-11-05', time: '09:00' }),
					then: 'enchufe',
					plug: { ...plug, on: false, minutes: null }
				})
			],
			'08:00',
			'23:59'
		);
		expect(out.map((o) => [o.at, o.does])).toEqual([
			['09:00', 'enchufe'],
			[null, null]
		]);
		expect(out[0]!.said).toBe('Encendería «Termo» 1 hora. Porque son las 09:00 del miércoles 4.');
		expect(out[1]!.said).toBe('Entonces no le toca: se mira el jueves 5 a las 09:00.');
	});

	test('a sensor’s temperature (#557): only a recent reading; «la casa», the one marked', async () => {
		const cold = (degrees: number, below = true, sensorId: string | null = null) =>
			ruleOf({
				when: when({ kind: 'cada_dia', time: '09:00' }),
				conditions: [
					{
						kind: 'temperatura',
						words: [],
						negate: false,
						temperature: { sensorId, name: sensorId ? 'Dormitorio' : null, below, degrees }
					}
				]
			});
		const sensors: SensorNow[] = [
			{ id: 's1', name: 'Salón', home: true, tempC: 13.4, ageMin: 20 },
			{ id: 's2', name: 'Dormitorio', home: false, tempC: 19, ageMin: 200 }
		];
		const w = { ...worldAt(minutesOf(DAY, '09:00'), []), sensors: async () => sensors };
		expect(await conditionsHold(w, cold(15))).toEqual({
			ok: true,
			why: ['en casa hay 13,4 °C, menos de 15 °C'],
			unknown: false
		});
		expect(await conditionsHold(w, cold(26, false))).toEqual({
			ok: false,
			why: ['en casa hay 13,4 °C, no más de 26 °C'],
			unknown: false
		});
		expect(await conditionsHold(w, cold(25, true, 's2'))).toEqual({
			ok: false,
			why: [
				'no sé la temperatura de «Dormitorio»: la última lectura de «Dormitorio» es de hace 3 h'
			],
			unknown: true
		});
		// Not known: not even negated.
		const negated = cold(15);
		negated.spec.conditions![0]!.negate = true;
		expect((await conditionsHold(w, negated)).ok).toBe(false);
		expect(
			await conditionsHold(
				{ ...w, sensors: async () => sensors.map((x) => ({ ...x, home: false })) },
				cold(15)
			)
		).toMatchObject({
			ok: false,
			unknown: true,
			why: [expect.stringContaining('se marca en Enchufes → Temperatura')]
		});
		expect(await conditionsHold(worldAt(minutesOf(DAY, '09:00'), []), cold(15))).toMatchObject({
			unknown: true,
			why: ['no sé la temperatura de los sensores']
		});
		// A condition that does not hold besides: not «unknown», it would not do it anyway.
		const both = cold(25, true, 's2');
		both.spec.conditions!.push({ kind: 'nevera', words: ['pan'], negate: false });
		expect((await conditionsHold(w, both)).unknown).toBe(false);
	});

	test('something sounding at home (#708): music, the TV or anything; not known, not done', async () => {
		const unless = (sounding: 'cualquiera' | 'musica' | 'tele') =>
			ruleOf({
				when: when({ kind: 'lugar', words: ['casa'], place: 'llega' }),
				then: 'musica',
				conditions: [{ kind: 'casa_suena', words: [], negate: true, sounding }]
			});
		const at = worldAt(minutesOf(DAY, '19:00'), []);
		const tv = {
			...at,
			soundingAtHome: async () => [
				{ what: 'tele' as const, said: 'se está viendo «Friends» en el salón' }
			]
		};
		expect(await conditionsHold(tv, unless('cualquiera'))).toEqual({
			ok: false,
			why: ['en casa se está viendo «Friends» en el salón'],
			unknown: false
		});
		expect(await conditionsHold(tv, unless('tele'))).toMatchObject({ ok: false });
		expect(await conditionsHold(tv, unless('musica'))).toEqual({
			ok: true,
			why: ['en casa no suena música'],
			unknown: false
		});
		const quiet = { ...at, soundingAtHome: async () => [] };
		expect(await conditionsHold(quiet, unless('cualquiera'))).toEqual({
			ok: true,
			why: ['en casa no suena nada'],
			unknown: false
		});
		// The house not answering: not known, not done.
		const asleep = { ...at, soundingAtHome: async () => 'la casa no contestaba' };
		expect(await conditionsHold(asleep, unless('cualquiera'))).toEqual({
			ok: false,
			why: ['la casa no contestaba'],
			unknown: true
		});
		// A moment to come (a simulation): it does not stop it.
		expect(await conditionsHold(at, unless('cualquiera'))).toEqual({
			ok: true,
			why: ['lo que suene en casa no se sabe de antemano'],
			unknown: false
		});
	});

	test('being at one of my places (#708): mine only; not connected, not known', async () => {
		const atHome = (negate: boolean, userId: string | null = 'yo') =>
			ruleOf(
				{
					when: when({ kind: 'cada_dia', time: '19:00' }),
					conditions: [{ kind: 'en_lugar', words: ['casa'], negate }]
				},
				{ userId }
			);
		const at = worldAt(minutesOf(DAY, '19:00'), []);
		const home = { ...at, placesNow: async () => ['Casa'] };
		expect(await conditionsHold(home, atHome(false))).toEqual({
			ok: true,
			why: ['estás en «Casa»'],
			unknown: false
		});
		expect(await conditionsHold(home, atHome(true))).toMatchObject({ ok: false });
		const out = { ...at, placesNow: async () => ['Trabajo'] };
		expect(await conditionsHold(out, atHome(true))).toEqual({
			ok: true,
			why: ['no estás en «casa»'],
			unknown: false
		});
		// A house's rule never knows where anyone is.
		expect(await conditionsHold(home, atHome(false, null))).toEqual({
			ok: false,
			why: ['una regla de la casa no sabe dónde está nadie'],
			unknown: false
		});
		const unlinked = { ...at, placesNow: async () => 'no tienes OwnTracks conectado' };
		expect(await conditionsHold(unlinked, atHome(true))).toMatchObject({
			ok: false,
			unknown: true
		});
		// A moment to come: it does not stop it.
		expect((await conditionsHold(at, atHome(false))).ok).toBe(true);
	});

	test('a span of time (#708): its days, across midnight from the day it starts', () => {
		// 2026-11-06 is a Friday, the 7th a Saturday.
		const weekdays = {
			from: null,
			to: null,
			days: ['lunes', 'martes', 'miercoles', 'jueves', 'viernes']
		} as const;
		expect(inWindow({ ...weekdays, days: [...weekdays.days] }, '2026-11-06', '12:00')).toBe(true);
		expect(inWindow({ ...weekdays, days: [...weekdays.days] }, '2026-11-07', '12:00')).toBe(false);
		const night = { from: '22:00', to: '07:00', days: ['viernes' as const] };
		expect(inWindow(night, '2026-11-06', '23:30')).toBe(true);
		expect(inWindow(night, '2026-11-07', '03:00')).toBe(true);
		expect(inWindow(night, '2026-11-07', '23:30')).toBe(false);
		expect(inWindow(night, '2026-11-06', '03:00')).toBe(false);
		const after = { from: '22:00', to: null, days: [] };
		expect(inWindow(after, DAY, '22:00')).toBe(true);
		expect(inWindow(after, DAY, '21:59')).toBe(false);
		const before = { from: null, to: '08:00', days: [] };
		expect(inWindow(before, DAY, '07:59')).toBe(true);
		expect(inWindow(before, DAY, '08:00')).toBe(false);
	});

	test('night where the family lives (#708): from sunset to sunrise', async () => {
		const dark = (negate = false) =>
			ruleOf({
				when: when({ kind: 'cada_dia', time: '09:00' }),
				conditions: [{ kind: 'de_noche', words: [], negate }]
			});
		const where: [number, number] = [-2.1, 37.6];
		const set = localTime(sunsetOf(where, DAY)!);
		const rise = localTime(sunriseOf(where, DAY)!);
		const at = (time: string) => worldAt(minutesOf(DAY, time), []);
		expect(await conditionsHold({ ...at(set), time: set }, dark())).toEqual({
			ok: true,
			why: [`ya es de noche (anocheció a las ${set})`],
			unknown: false
		});
		expect(await conditionsHold({ ...at('12:00'), time: '12:00' }, dark())).toEqual({
			ok: false,
			why: [`todavía es de día (anochece a las ${set})`],
			unknown: false
		});
		expect((await conditionsHold({ ...at('12:00'), time: '12:00' }, dark(true))).ok).toBe(true);
		expect(await conditionsHold({ ...at('03:00'), time: '03:00' }, dark())).toMatchObject({
			ok: true,
			why: [`todavía es de noche (amanece a las ${rise})`]
		});
		expect(await conditionsHold({ ...at('03:00'), home: async () => null }, dark())).toMatchObject({
			ok: false,
			unknown: true
		});
	});

	test('the weather: the first half hour it comes, once', async () => {
		const rain = { what: 'lluvia', hours: 3, threshold: 60, where: 'casa' } as const;
		const out = await run(
			[ruleOf({ when: when({ kind: 'tiempo', weather: rain }) })],
			'10:00',
			'23:59'
		);
		expect(out).toHaveLength(1);
		expect(out[0]!.at).toBe('13:00');
		expect(out[0]!.said).toContain('va a llover (80 % a las 15:00) en casa');
	});

	test('a condition that does not hold: why not, at its time', async () => {
		const [o] = await run(
			[
				ruleOf({
					when: when({ kind: 'cada_dia', time: '09:00' }),
					conditions: [{ kind: 'nevera', words: ['pan'], negate: false }]
				})
			],
			'08:00',
			'23:59'
		);
		expect(o!.at).toBe('09:00');
		expect(o!.does).toBeNull();
		expect(o!.said).toBe('No avisaría: son las 09:00 pero no hay nada en la nevera con «pan».');
	});

	test('a deduction, remembered for the rules after it and through the chain', async () => {
		const washing = ruleOf({
			when: when({ kind: 'cada_dia', time: '10:00' }),
			then: 'deducir',
			deduce: { text: 'Hay ropa tendida', days: 0 }
		});
		const rainOnClothes = ruleOf({
			when: when({
				kind: 'tiempo',
				weather: { what: 'lluvia', hours: 3, threshold: 60, where: 'casa' }
			}),
			conditions: [{ kind: 'recuerdo', words: ['ropa', 'tendida'], negate: false }]
		});
		const chained = ruleOf({ when: when({ kind: 'recuerdo', words: ['ropa'] }) });
		const out = await run([rainOnClothes, chained, washing], '09:00', '23:59');
		expect(out.map((o) => [o.at, o.does, o.understood])).toEqual([
			['10:00', 'deduce', washing.understood],
			['10:00', 'avisa', chained.understood],
			['13:00', 'avisa', rainOnClothes.understood]
		]);
		expect(out[2]!.said).toContain('recuerdo «Hay ropa tendida»');
	});

	test('what waits for something to happen: whether it would hold then; paused, nothing', async () => {
		const out = await run(
			[
				ruleOf({
					when: when({ kind: 'nevera', words: ['leche'] }),
					conditions: [{ kind: 'agenda_hoy', words: ['abuelos'], negate: false }]
				}),
				ruleOf({ when: when({ kind: 'cada_dia', time: '08:30' }) }, { paused: true })
			],
			'08:00',
			'08:59'
		);
		expect(out.map((o) => o.said)).toEqual([
			'Se mira cuando ponen en la nevera algo con «leche». Si pasara entonces, avisaría: hoy hay «Vienen los abuelos» en la Agenda.',
			'En pausa: no haría nada.'
		]);
	});
});

describe('y si…', () => {
	test('the weather made up: every hour of it, the rest calm', () => {
		const h = madeUpWeather(DAY, '22:40', 'helada', 3);
		expect(h.map((x) => x.at)).toEqual([`${DAY}T22:00`, `${DAY}T23:00`, '2026-11-05T00:00']);
		expect(h.every((x) => x.temperature === -3 && x.rain === 0)).toBe(true);
	});

	test('that it freezes, instead of the forecast', async () => {
		const frost = { what: 'helada', hours: 12, threshold: 0, where: 'casa' } as const;
		const rules = [ruleOf({ when: when({ kind: 'tiempo', weather: frost }) })];
		expect((await run(rules, '20:00', '23:59'))[0]!.does).toBeNull();
		const [o] = await run(rules, '20:00', '23:59', { weather: 'helada' });
		expect([o!.at, o!.does]).toEqual(['20:00', 'avisa']);
		expect(o!.said).toContain('va a helar (-3 °C a las 20:00) en casa');
	});

	test('that I am away: my rules and the house’s see it, another’s does not', async () => {
		const away = [{ kind: 'de_viaje', words: [], negate: false }] as RuleSpec['conditions'];
		const mine = ruleOf({ when: when({ kind: 'cada_dia', time: '09:00' }), conditions: away });
		const house = ruleOf(
			{ when: when({ kind: 'cada_dia', time: '09:00' }), conditions: away },
			{
				userId: null
			}
		);
		const other = ruleOf(
			{ when: when({ kind: 'cada_dia', time: '09:00' }), conditions: away },
			{
				userId: 'otra'
			}
		);
		const out = await run([mine, house, other], '09:00', '09:59', { away: true });
		expect(out.map((o) => o.does)).toEqual(['avisa', 'avisa', null]);
		expect(out[0]!.said).toContain('estás de viaje («un viaje (de prueba)»)');
		expect(out[1]!.said).toContain('alguien está de viaje');
	});

	test('the doses all marked: none late', async () => {
		const rules = [ruleOf({ when: when({ kind: 'toma_sin_marcar' }) })];
		expect((await run(rules, '09:00', '10:59'))[0]!.does).toBe('avisa');
		const [o] = await run(rules, '09:00', '10:59', { doses: 'marcadas' });
		expect(o!.said).toBe(
			'Entonces no le toca: se mira cuando una toma de Medicación sigue sin marcar.'
		);
	});

	test('something said: the rules waiting for it, and what they deduce, through', async () => {
		const washing = ruleOf({
			when: when({ kind: 'dicho', words: ['lavadora'] }),
			then: 'deducir',
			deduce: { text: 'Hay ropa tendida', days: 0 }
		});
		const clothes = ruleOf({
			when: when({
				kind: 'tiempo',
				weather: { what: 'lluvia', hours: 3, threshold: 60, where: 'casa' }
			}),
			conditions: [{ kind: 'recuerdo', words: ['ropa'], negate: false }]
		});
		const other = ruleOf({ when: when({ kind: 'dicho', words: ['basura'] }) });
		const out = await run([washing, clothes, other], '10:00', '23:59', {
			happens: { kind: 'dicho', text: 'voy a poner la lavadora' }
		});
		expect(out.map((o) => [o.at, o.does])).toEqual([
			['10:00', 'deduce'],
			['10:00', null],
			['13:00', 'avisa']
		]);
		expect(out[0]!.said).toContain('dicen «voy a poner la lavadora» a las 10:00');
		expect(out[1]!.said).toBe('No avisaría: «voy a poner la lavadora» no dice «basura».');
	});

	test('a plug that ends (#528): the washing machine, by its name; not when it starts', async () => {
		const ends = ruleOf({
			when: when({ kind: 'enchufe', words: ['lavadora'], plug: 'termina' }),
			then: 'deducir',
			deduce: { text: 'Hay ropa tendida', days: 0 }
		});
		const starts = ruleOf({
			when: when({ kind: 'enchufe', words: ['lavadora'], plug: 'empieza' })
		});
		const dishes = ruleOf({ when: when({ kind: 'enchufe', words: ['lavavajillas'] }) });
		const out = await run([ends, starts, dishes], '10:00', '10:59', {
			happens: { kind: 'enchufe_termina', text: 'Lavadora' }
		});
		const of = (r: Rule) => out.find((o) => o.id === r.id)!;
		expect(of(ends).does).toBe('deduce');
		expect(of(ends).said).toContain('«Lavadora» ha terminado a las 10:00');
		expect(of(starts).said).toBe('No avisaría: espera a que empiece.');
		expect(of(dishes).said).toBe('No avisaría: «Lavadora» no es «lavavajillas».');
	});

	test("arriving at a place (#593): only one's own rules, by its moment and name", async () => {
		const home = ruleOf({ when: when({ kind: 'lugar', words: ['casa'], place: 'llega' }) });
		const leaving = ruleOf({ when: when({ kind: 'lugar', words: ['casa'], place: 'sale' }) });
		const work = ruleOf({ when: when({ kind: 'lugar', words: ['trabajo'] }) });
		const others = ruleOf({ when: when({ kind: 'lugar', words: ['casa'] }) }, { userId: 'ana' });
		const house = ruleOf({ when: when({ kind: 'lugar', words: ['casa'] }) }, { userId: null });
		const out = await run([home, leaving, work, others, house], '19:00', '19:59', {
			happens: { kind: 'lugar_llega', text: 'Casa' }
		});
		const of = (r: Rule) => out.find((o) => o.id === r.id)!;
		expect(of(home).does).toBe('avisa');
		expect(of(home).said).toContain('has llegado a «Casa» a las 19:00');
		expect(of(leaving).said).toBe('No avisaría: espera a que salgas.');
		expect(of(work).said).toBe('No avisaría: «Casa» no es «trabajo».');
		expect(of(others).does).toBeNull();
		expect(of(house).does).toBeNull();
	});

	test('a tree (#710): each side by its conditions, and what comes after both', async () => {
		const lamp = { plugId: 'p1', name: 'Lámpara salón', on: true, minutes: 30 };
		const notice = (text: string) => ({
			to: 'yo' as const,
			userIds: [],
			names: [],
			text,
			level: 'normal' as const
		});
		const home = ruleOf({
			when: when({ kind: 'lugar', words: ['casa'], place: 'llega' }),
			nodes: [
				{
					id: 'p1',
					said: '',
					if: [{ kind: 'casa_suena', words: [], negate: true, sounding: 'cualquiera' }],
					then: 'p2',
					else: 'p3'
				},
				{ id: 'p2', said: '', do: { then: 'musica', notice: notice('') }, next: 'p4' },
				{
					id: 'p3',
					said: '',
					do: { then: 'avisar', notice: notice('Ya hay algo puesto') },
					next: 'p4'
				},
				{
					id: 'p4',
					said: '',
					if: [{ kind: 'de_noche', words: [], negate: false }],
					then: 'p5',
					else: null
				},
				{ id: 'p5', said: '', do: { then: 'enchufe', plug: lamp, notice: notice('') }, next: null }
			]
		});
		const tv = async () => [
			{ what: 'tele' as const, said: 'se está viendo «Friends» en el salón' }
		];
		// 19:00 in November: night. Friends on: told, and the lamp.
		const night = { ...worldAt(minutesOf(DAY, '19:00'), []), soundingAtHome: tv };
		const out = await walk(night, home);
		expect(out.steps.map((s) => s.act.then)).toEqual(['avisar', 'enchufe']);
		expect(out.steps[0]!.why).toEqual(['en casa se está viendo «Friends» en el salón']);
		expect(out.steps[1]!.why[1]).toContain('ya es de noche');
		// Noon, nothing on: the music, and no lamp.
		const noon = { ...worldAt(minutesOf(DAY, '12:00'), []), soundingAtHome: async () => [] };
		expect((await walk(noon, home)).steps.map((s) => s.act.then)).toEqual(['musica']);
		// The house not answering: it stops there, nothing done.
		const asleep = { ...night, soundingAtHome: async () => 'la casa no contestaba' };
		expect(await walk(asleep, home)).toMatchObject({
			steps: [],
			why: ['la casa no contestaba'],
			unknown: true
		});
		// «¿Qué pasaría…?» arriving at 19:00: what sounds not known beforehand, so the music, then the lamp.
		const sim = await run([home], '19:00', '19:59', {
			happens: { kind: 'lugar_llega', text: 'Casa' }
		});
		expect(sim.map((o) => o.does)).toEqual(['musica', 'enchufe']);
		expect(sim[1]!.said).toContain('Encendería «Lámpara salón» 30 min');
	});

	test('`begin` (#711, phase 4): walked again if the AI fails, then its rescue; what it does not attend to, stops', async () => {
		const notice = (text: string) => ({
			to: 'yo' as const,
			userIds: [],
			names: [],
			text,
			level: 'normal' as const
		});
		const tryRule = (
			errors: ('ia_falla' | 'sin_saber')[],
			onFailure: 'parar' | 'seguir' = 'parar'
		) =>
			ruleOf({
				when: when({ kind: 'lugar', words: ['casa'], place: 'llega' }),
				nodes: [
					{
						id: 't',
						said: '',
						try: { body: 'a', rescue: 'r', errors, retry: 2, waitS: 5, onFailure },
						next: 'z'
					},
					{
						id: 'a',
						said: '',
						ask: { question: '¿Frío?', returns: 'si_no' as const, choices: [], into: 'frio' },
						next: 'b'
					},
					{
						id: 'b',
						said: '',
						if: [
							{
								kind: 'respuesta' as const,
								words: [],
								negate: false,
								answer: { name: 'frio', compare: 'si' as const, value: null }
							}
						],
						then: 'c',
						else: null
					},
					{ id: 'c', said: '', do: { then: 'avisar', notice: notice('Abrígate') }, next: null },
					{ id: 'r', said: '', do: { then: 'avisar', notice: notice('Sin IA') }, next: null },
					{ id: 'z', said: '', do: { then: 'avisar', notice: notice('Hola') }, next: null }
				]
			});
		const base = worldAt(minutesOf(DAY, '12:00'), []);
		const waits: number[] = [];
		const answering = (answers: (boolean | 'falla')[]) => ({
			...base,
			wait: async (s: number) => {
				waits.push(s);
			},
			askAi: async () => {
				const a = answers.shift();
				return a === 'falla' || a === undefined ? { problem: 'la IA no ha contestado' } : a;
			}
		});
		const texts = (o: { steps: { act: { notice: { text: string } } }[] }) =>
			o.steps.map((s) => s.act.notice.text);
		// Fails once, then answers: walked again, 5 s later, as if it had not failed.
		let out = await walk(answering(['falla', true]), tryRule(['ia_falla']));
		expect(texts(out)).toEqual(['Abrígate', 'Hola']);
		expect(waits).toEqual([5]);
		expect(out.why).not.toContain('la IA no ha contestado');
		// Fails every time: 2 more, then its rescue, and on.
		waits.length = 0;
		out = await walk(answering(['falla', 'falla', 'falla', true]), tryRule(['ia_falla']));
		expect(texts(out)).toEqual(['Sin IA', 'Hola']);
		expect(waits).toEqual([5, 5]);
		expect(out.why).toContain('así que hago lo previsto si falla');
		// Not what it attends to: the rule stops there.
		out = await walk(answering(['falla']), tryRule(['sin_saber']));
		expect(out).toMatchObject({ steps: [], unknown: true, error: 'ia_falla' });
		// Probar (no AI asked): what follows a question depends on it, as always.
		expect(await walk(base, tryRule(['ia_falla']))).toMatchObject({ asking: '¿Frío?' });
	});

	test('`expand` (#711): written by the AI when reached; what it was not allowed, offered', async () => {
		const notice = (text: string, to: 'yo' | 'casa' = 'yo') => ({
			to,
			userIds: [],
			names: [],
			text,
			level: 'normal' as const
		});
		const deciding = ruleOf({
			when: when({ kind: 'lugar', words: ['casa'], place: 'llega' }),
			nodes: [
				{
					id: 'p1',
					said: '',
					expand: { prompt: '¿Hace falta algo?', allow: ['avisar' as const] },
					next: 'p2'
				},
				{ id: 'p2', said: '', do: { then: 'avisar', notice: notice('Hola') }, next: null }
			]
		});
		const w = worldAt(minutesOf(DAY, '12:00'), []);
		// Not asked (Probar, a simulation): said, and what comes after goes on.
		const tried = await walk(w, deciding);
		expect(tried).toMatchObject({ expanding: '¿Hace falta algo?', unknown: false });
		expect(tried.steps.map((s) => s.act.notice.text)).toEqual(['Hola']);
		// Asked: its own notice alone; to the whole house or a plug, offered.
		const asked = await walk(
			{
				...w,
				expandAi: async () => [
					{ id: 'p1', said: '', do: { then: 'avisar', notice: notice('Mío') }, next: 'p2' },
					{
						id: 'p2',
						said: '',
						do: { then: 'avisar', notice: notice('De todos', 'casa') },
						next: 'p3'
					},
					{
						id: 'p3',
						said: '',
						do: {
							then: 'enchufe',
							plug: { plugId: 'l1', name: 'Lámpara salón', on: true, minutes: 30 },
							notice: notice('')
						},
						next: null
					}
				]
			},
			deciding
		);
		expect(asked.steps.map((s) => [s.act.then, !!s.act.supervised])).toEqual([
			['avisar', false],
			['avisar', true],
			['enchufe', true],
			['avisar', false]
		]);
		expect(asked.steps[0]!.why).toEqual(['la IA lo decide para «¿Hace falta algo?»']);
		// It could not: stops there, nothing done.
		expect(
			await walk({ ...w, expandAi: async () => ({ problem: 'la IA no ha contestado' }) }, deciding)
		).toMatchObject({ steps: [], unknown: true, why: ['la IA no ha contestado'] });
		// «¿Qué pasaría…?»: the AI would decide; then the rest.
		const sim = await run([deciding], '19:00', '19:59', {
			happens: { kind: 'lugar_llega', text: 'Casa' }
		});
		expect(sim.map((o) => o.does)).toEqual(['decide', 'avisa']);
		expect(sim[0]!.said).toStartWith('La IA pensaría «¿Hace falta algo?» y decidiría qué hacer');
	});

	test('a question to the AI (#710): asked with what happened, its answer decides; not in a simulation', async () => {
		const notice = {
			to: 'yo' as const,
			userIds: [],
			names: [],
			text: 'Cita médica',
			level: 'normal' as const
		};
		const doctor = ruleOf({
			when: when({ kind: 'lugar', words: ['casa'], place: 'llega' }),
			nodes: [
				{
					id: 'p1',
					said: '',
					ask: {
						question: '¿Hay que comprar algo?',
						returns: 'si_no',
						choices: [],
						into: 'compra'
					},
					next: 'p2'
				},
				{
					id: 'p2',
					said: '',
					if: [
						{
							kind: 'respuesta',
							words: [],
							negate: false,
							answer: { name: 'compra', compare: 'si', value: null }
						}
					],
					then: 'p3',
					else: null
				},
				{ id: 'p3', said: '', do: { then: 'avisar', notice }, next: null }
			]
		});
		const asked: { because: string; why: string[] }[] = [];
		const base = worldAt(minutesOf(DAY, '19:00'), []);
		const yes = {
			...base,
			askAi: async (_r: Rule, _a: unknown, known: { because: string; why: string[] }) => (
				asked.push(known),
				true
			)
		};
		const out = await walk(yes, doctor, 'has llegado a «Casa»');
		expect(asked).toEqual([{ because: 'has llegado a «Casa»', why: [] }]);
		expect(out.steps.map((s) => s.act.notice.text)).toEqual(['Cita médica']);
		expect(out.steps[0]!.why).toEqual([
			'la IA contesta «sí» a «¿Hay que comprar algo?»',
			'la IA ha contestado «sí» a «compra»'
		]);
		expect((await walk({ ...base, askAi: async () => false }, doctor)).steps).toEqual([]);
		// It not answering: unknown, nothing done.
		const silent = await walk(
			{ ...base, askAi: async () => ({ problem: 'la IA no ha contestado' }) },
			doctor
		);
		expect(silent).toMatchObject({ steps: [], unknown: true, why: ['la IA no ha contestado'] });
		// No AI to ask (a simulation): it says it would ask, and stops.
		expect(await walk(base, doctor)).toMatchObject({ steps: [], asking: '¿Hay que comprar algo?' });
		const sim = await run([doctor], '19:00', '19:59', {
			happens: { kind: 'lugar_llega', text: 'Casa' }
		});
		expect(sim[0]!.does).toBeNull();
		expect(sim[0]!.said).toContain(
			'preguntaría a la IA «¿Hay que comprar algo?» y lo demás depende de lo que conteste'
		);
	});

	test('the ready one for the washing (#528): rain soon, not out; dry, hung and then picked up', async () => {
		const ready = RULE_TEMPLATES.find((t) => t.id === 'ropa-lluvia')!;
		const rules = ready.rules.map((t) => ruleOf(t.spec));
		const [dried, notOut, , pickUp] = rules;
		const ends = (at: string) =>
			run(rules, at, '23:59', { happens: { kind: 'enchufe_termina', text: 'Lavadora' } });
		// At 10:00 it rains at 15:00, within 6 hours: not hung out, so nothing to pick up.
		let out = await ends('10:00');
		let of = (r: Rule) => out.find((o) => o.id === r.id)!;
		expect(of(notOut!).does).toBe('avisa');
		expect(of(notOut!).said).toContain('mejor no tiendas la ropa fuera');
		expect(of(dried!).does).toBeNull();
		expect(of(pickUp!).does).toBeNull();
		// At 7:00 dry until 13:00: hung out; at 13:00, the rain of 15:00 within 3 hours: «recoge la ropa».
		out = await ends('07:00');
		of = (r: Rule) => out.find((o) => o.id === r.id)!;
		expect(of(dried!).does).toBe('deduce');
		expect(of(notOut!).does).toBeNull();
		expect([of(pickUp!).at, of(pickUp!).does]).toEqual(['13:00', 'avisa']);
	});

	test('ready: clothes hung out, an hour before sunset, «recoge la ropa» (#666)', async () => {
		const [pickUp] = RULE_TEMPLATES.find((t) => t.id === 'ropa-anochecer')!.rules.map((t) =>
			ruleOf(t.spec)
		);
		const [hung] = RULE_TEMPLATES.find((t) => t.id === 'ropa-lluvia')!.rules.map((t) =>
			ruleOf(t.spec)
		);
		const sunset = localTime(sunsetOf([-2.1, 37.6], DAY)!);
		const hourBefore = momentOf(minutesOf(DAY, sunset) - 60).time;
		// Nothing hung out: no.
		let [o] = await run([pickUp!], '07:00', '23:59');
		expect([o!.at, o!.does]).toEqual([hourBefore, null]);
		expect(o!.said).toContain('no recuerdo nada con «ropa» y «tendida»');
		// The washing machine ends at 7:00, dry till 13:00: hung out, and an hour before sunset, told.
		const out = await run([hung!, pickUp!], '07:00', '23:59', {
			happens: { kind: 'enchufe_termina', text: 'Lavadora' }
		});
		o = out.find((x) => x.id === pickUp!.id)!;
		expect([o!.at, o!.does]).toEqual([hourBefore, 'avisa']);
		expect(o!.said).toBe(
			`Te avisaría: «Recoge la ropa antes de que anochezca». Porque anochece a las ${sunset} y falta 1 hora y recuerdo «Hay ropa tendida» (porque «Lavadora» ha terminado a las 07:00 y no va a llover en casa en las próximas 6 h).`
		);
	});

	test('something put on the fridge: there for the conditions too', async () => {
		const [o] = await run(
			[
				ruleOf({
					when: when({ kind: 'cada_dia', time: '11:00' }),
					conditions: [{ kind: 'nevera', words: ['pan'], negate: false }]
				})
			],
			'10:00',
			'11:59',
			{ happens: { kind: 'nevera', text: 'pan de molde' } }
		);
		expect(o!.does).toBe('avisa');
		expect(o!.said).toContain('en la nevera pone «pan de molde»');
	});

	test('something bought (#451): deduced once, with what fitted, and chained', async () => {
		const fridge = ruleOf({
			when: when({ kind: 'compra', words: ['bebida'] }),
			then: 'deducir',
			deduce: { text: 'Probablemente hay bebida en la nevera', days: 7 }
		});
		const party = ruleOf({ when: when({ kind: 'recuerdo', words: ['bebida'] }) });
		const out = await run([fridge, party], '10:00', '10:59', {
			happens: { kind: 'compra', text: 'Bebidas de cola, pan, Bebida isotónica' }
		});
		expect(out.map((o) => o.does)).toEqual(['deduce', 'avisa']);
		expect(out[0]!.said).toContain(
			'(vale 7 días más), porque han comprado: Bebidas de cola, Bebida isotónica.'
		);
	});

	test('something bought that starts a timer: how long and what for, in the house', async () => {
		const freezer = ruleOf({
			when: when({ kind: 'compra', words: ['bebida'] }),
			then: 'temporizador',
			timer: { minutes: 60, label: 'Sacar las bebidas del congelador' }
		});
		const [o] = await run([freezer], '10:00', '10:59', {
			happens: { kind: 'compra', text: 'Bebidas de cola, pan' }
		});
		expect(o!.does).toBe('temporizador');
		expect(o!.said).toBe(
			'Pondría un temporizador de 1 hora en casa: «Sacar las bebidas del congelador». Porque han comprado: Bebidas de cola.'
		);
		const [not] = await run([freezer], '10:00', '10:59', {
			happens: { kind: 'compra', text: 'pan' }
		});
		expect(not!.said).toBe(
			'No pondría un temporizador de 1 hora en casa: «Sacar las bebidas del congelador»: «pan» no tiene «bebida».'
		);
	});

	test('something bought that is not it: why not', async () => {
		const [o] = await run(
			[ruleOf({ when: when({ kind: 'compra', words: ['bebida'] }) })],
			'10:00',
			'10:59',
			{ happens: { kind: 'compra', text: 'pan, leche' } }
		);
		expect(o!.does).toBeNull();
		expect(o!.said).toBe('No avisaría: «pan, leche» no tiene «bebida».');
	});
});

describe('something said, by its meaning', () => {
	const back = ruleOf({ when: when({ kind: 'dicho', words: ['vuelto', 'viaje'] }) });

	test('«ya estoy en casa» for «cuando vuelva del viaje»: asked, as the others', async () => {
		const asked: string[] = [];
		const w: World = {
			...worldAt(minutesOf(DAY, '10:00'), []),
			meaning: async (_r, kind, text) => {
				asked.push(`${kind}:${text}`);
				return { ok: text.includes('casa'), why: 'ha vuelto' };
			}
		};
		expect(await fits(w, back, back.spec.when.words, 'dicho', 'ya estoy en casa')).toEqual({
			ok: true,
			why: ', que encaja con «vuelto» y «viaje» (ha vuelto)'
		});
		expect((await fits(w, back, back.spec.when.words, 'dicho', '¿qué hora es?')).ok).toBe(false);
		expect(asked).toEqual(['dicho:ya estoy en casa', 'dicho:¿qué hora es?']);
	});

	test('by its words, nothing asked; not known, words only', async () => {
		const w = worldAt(minutesOf(DAY, '10:00'), []);
		expect((await fits(w, back, back.spec.when.words, 'dicho', 'ya he vuelto del viaje')).ok).toBe(
			true
		);
		expect((await fits(w, back, back.spec.when.words, 'dicho', 'ya estoy en casa')).ok).toBe(false);
	});
});

describe('fittingAll (#451)', () => {
	test('by words first, the rest in one question, in their order', async () => {
		const asked: string[][] = [];
		const w: World = {
			...worldAt(minutesOf(DAY, '10:00'), []),
			meanings: async (_r, _kind, texts) => {
				asked.push(texts);
				return texts.map((t) => ({ ok: t.startsWith('CERV'), why: '' }));
			}
		};
		const r = ruleOf({ when: when({ kind: 'compra', words: ['bebida'] }) });
		const found = await fittingAll(w, r, ['bebida'], 'compra', [
			'CERV MAHOU (Alcohol)',
			'PAN BARRA (Panadería)',
			'COCA COLA Z (Bebidas)'
		]);
		expect(found).toEqual(['CERV MAHOU (Alcohol)', 'COCA COLA Z (Bebidas)']);
		expect(asked).toEqual([['CERV MAHOU (Alcohol)', 'PAN BARRA (Panadería)']]);
	});

	test('its reason: tags off, at most four', () => {
		expect(boughtWhy('Mercadona', ['A (Bebidas)', 'B (Alcohol)'])).toBe(
			'han comprado en Mercadona: A, B'
		);
		expect(itemsSaid(['a', 'b', 'c', 'd', 'e', 'f'])).toBe('a, b, c, d y 2 más');
	});
});
