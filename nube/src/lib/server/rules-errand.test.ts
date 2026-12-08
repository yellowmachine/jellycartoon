import { beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import { localDay, localTime } from 'comun/agenda.ts';
import * as schema from './db/schema.ts';
import { family, inbox, rule, user } from './db/schema.ts';
import type { Kitchen } from './fridge.ts';
import type { Notice, PlanProposal } from './inbox-store.ts';
import type { RuleSpec } from '#lib/rules.ts';
import { minutesOf, momentOf } from './rule-check.ts';
import { testKitchens } from './test-kitchens.ts';
import { appRole } from './test-roles.ts';

/**
 * An errand (#557) as the server does it, every minute, on a real Postgres (PGlite) as the app's
 * role: at its time, its plug switched with the plug's own timer, once, and kept why; a plug that
 * cannot (its padlock, not connected), whom it is for told; its moment gone by without holding,
 * paused for good with why. The plugs, the notices and the rest of the family's world, faked.
 */

const db = drizzle(new PGlite(), { schema });
const { kitchen, wholeFamily } = testKitchens(db);

class PlugOffline extends Error {}
const switched: { id: string; on: boolean; backAfterS?: number }[] = [];
let plugAnswer: 'ok' | 'locked' | 'offline' = 'ok';
/** Answers in turn, before `plugAnswer` (#711: a plug that comes back on a retry). */
const plugAnswers: ('ok' | 'locked' | 'offline')[] = [];
let switchTries = 0;
const told: { to: string[]; title: string; body: string; url: string }[] = [];
const memories: string[] = [];

mock.module('#lib/server/plugs/hub.ts', () => ({
	PlugOffline,
	PlugRefused: class extends Error {}
}));
const pauses: { id: string; paused: boolean }[] = [];
/** The family's plugs, as Enchufes lists them: an `expand`'s are checked against them (#711). */
let plugsList: { id: string; name: string; kind: 'termo' }[] = [];
mock.module('#lib/server/plugs/plugs.ts', () => ({
	askSatellite: async () => null,
	HEAT_MS: 4 * 3_600_000,
	setPausedIn: async (_k: Kitchen, id: string, paused: boolean) => {
		if (plugAnswer === 'locked') return { heats: false, locked: true };
		pauses.push({ id, paused });
		return { heats: !paused };
	},
	plugsOf: async () => plugsList,
	switchIn: async (_k: Kitchen, id: string, on: boolean, backAfterS?: number) => {
		switchTries++;
		const answer = plugAnswers.shift() ?? plugAnswer;
		if (answer === 'offline') throw new PlugOffline('sin conexión');
		if (answer === 'locked') return 'locked';
		switched.push({ id, on, ...(backAfterS ? { backAfterS } : {}) });
		return true;
	}
}));
/** The family's sensors as they read now (#508), faked: the last reading and when. */
let sensorsNow: {
	id: string;
	name: string;
	home: boolean;
	tempC: number | null;
	at: string | null;
}[] = [];
mock.module('#lib/server/plugs/cause.ts', () => ({
	expect: () => {},
	unexpect: () => {},
	satelliteSwitched: async () => {}
}));
mock.module('#lib/server/plugs/sensors.ts', () => ({
	sensorsIn: async () => sensorsNow
}));
/** In the Buzón only, without the phone (#557, phase 3). */
const kept: { to: string[]; title: string; body: string }[] = [];
/** What a rule offered to do only with a yes (#711), as `tell` got it. */
const offered: { to: string[]; notice: Notice }[] = [];
mock.module('#lib/server/inbox.ts', () => ({
	keepQuietly: async (_f: string, to: string[], n: { title: string; body: string }) => {
		kept.push({ to, title: n.title, body: n.body });
	},
	tell: async (_f: string, to: string[], n: Notice) => {
		told.push({ to, title: n.title, body: n.body, url: n.url });
		if (n.proposal) offered.push({ to, notice: n });
	}
}));
mock.module('#lib/server/fridge.ts', () => ({
	// calories.ts's (#562), unused here.
	dayOf: (d: Date) => d.toISOString().slice(0, 10),
	houseKitchen: (familyId: string) => kitchen(familyId, null),
	wholeFamilyKitchen: (familyId: string) => wholeFamily(familyId),
	kitchenOf: async (userId: string) => kitchen('A', userId),
	fridgeState: async () => ({ notes: [], list: { items: [] } })
}));
mock.module('#lib/server/agenda/agenda.ts', () => ({
	agendaBetween: async () => ({ occurrences: [] }),
	agendaPeople: async () => [],
	familyAccounts: async () => ['ana'],
	familyPeople: async () => [{ name: 'Ana', userId: 'ana' }],
	personOf: async () => null
}));
mock.module('#lib/server/family-settings.ts', () => ({
	familyPlace: async () => null,
	openRouterKey: async () => (aiAnswer === null ? null : 'k')
}));
/** What the family's AI answers a rule's «pregunta» (#710); null, no key. */
let aiAnswer: unknown = null;
const pizcaAnswers: string[] = [];
const prompts: string[] = [];
mock.module('#lib/server/openrouter.ts', () => ({
	DEFAULT_MODEL: 'm',
	guessCost: () => 0,
	completeJson: async ({ prompt }: { prompt: string }) => {
		prompts.push(prompt);
		return { respuesta: aiAnswer, porque: 'x' };
	},
	// An `expand`'s steps (#711), in Pizca: each answer in turn.
	completeText: async ({ messages }: { messages: { content: string }[] }) => {
		prompts.push(messages.at(-1)!.content);
		return pizcaAnswers.shift() ?? '# nada';
	}
}));
// Where one is (#708): not connected.
mock.module('#lib/server/owntracks/owntracks.ts', () => ({
	owntracks: { placesInside: async () => null }
}));
mock.module('#lib/server/house.ts', () => ({
	houseAsleep: () => false,
	familyHasHouse: async () => false,
	sendHouse: async () => {
		throw new Error('sin casa');
	},
	// A rule's music home (#700).
	askHouse: async () => {
		throw new Error('sin casa');
	},
	HouseProblem: class extends Error {}
}));
mock.module('#lib/server/satellites.ts', () => ({
	// A rule's or an alarm's music, on its snapclient (#703).
	snapclientIdOf: (id: string) => `satelite-${id.slice(0, 8)}`,
	familySatellites: async () => [],
	sayOnSatellites: () => {}
}));
mock.module('#lib/server/memory.ts', () => ({
	listMemories: async () => memories.map((text) => ({ text })),
	remember: async () => {}
}));
mock.module('#lib/server/medication.ts', () => ({
	doseRuleLink: async () => null,
	dosesFor: async () => [],
	listMedication: async () => []
}));
mock.module('#lib/server/trips/planned.ts', () => ({ listPlannedTrips: async () => [] }));
mock.module('#lib/server/alarms/alarms.ts', () => ({ startTimerAt: async () => 'x' }));
mock.module('#lib/server/energy/solar.ts', () => ({ solarState: async () => null }));
mock.module('#lib/server/voice/settings.ts', () => ({
	voiceSettings: async () => ({ model: 'm', quiet: null })
}));

const { answerPlan, checkTimedRules, listErrands, moveErrand } = await import('./rules.ts');
const { keepInInbox, listInbox } = await import('./inbox-store.ts');

/** `minutes` from now on the wall's clock (negative, ago): its day and time. */
const fromNow = (minutes: number) => momentOf(minutesOf(localDay(), localTime()) + minutes);

const errand = (at: { day: string; time: string }, conditions: RuleSpec['conditions'] = []) => ({
	familyId: 'A',
	userId: 'ana',
	said: 'enciende el termo una hora',
	understood: 'Encenderé «Termo» 1 hora.',
	spec: {
		when: { kind: 'en_fecha', words: [], minutesBefore: 0, time: at.time, day: at.day },
		conditions,
		then: 'enchufe',
		plug: { plugId: 'p1', name: 'Termo', on: true, minutes: 60 },
		notice: { to: 'yo', userIds: [], names: [], text: '', level: 'normal' },
		once: true,
		say: false
	} satisfies RuleSpec
});

const ruleRow = async (id: number) => (await db.select().from(rule).where(eq(rule.id, id)))[0]!;

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../drizzle` });
	await appRole(db);
	await db.insert(family).values({ id: 'A', name: 'Casa A' });
	await db.insert(user).values({
		id: 'ana',
		name: 'Ana',
		email: 'ana@test.es',
		createdAt: new Date(),
		updatedAt: new Date()
	});
});

beforeEach(async () => {
	switched.length = 0;
	pauses.length = 0;
	told.length = 0;
	kept.length = 0;
	memories.length = 0;
	plugAnswer = 'ok';
	plugAnswers.length = 0;
	switchTries = 0;
	sensorsNow = [];
	aiAnswer = null;
	prompts.length = 0;
	offered.length = 0;
	pizcaAnswers.length = 0;
	plugsList = [];
	await db.delete(rule);
});

test('at its time: the plug on for an hour with its own timer, once, and why kept', async () => {
	const [{ id }] = await db
		.insert(rule)
		.values(errand(fromNow(-2)))
		.returning({ id: rule.id });
	const [{ id: later }] = await db
		.insert(rule)
		.values(errand(fromNow(30)))
		.returning({ id: rule.id });
	await checkTimedRules('A');
	await checkTimedRules('A');
	expect(switched).toEqual([{ id: 'p1', on: true, backAfterS: 3600 }]);
	const done = await ruleRow(id);
	expect(done.paused).toBe(true);
	expect(done.lastFiredAt).not.toBeNull();
	expect(done.lastWhy).toMatch(/^son las \d\d:\d\d del .+: encendido «Termo» 1 hora$/);
	expect(told).toEqual([]);
	// The one to come, untouched.
	expect((await ruleRow(later)).paused).toBe(false);
});

test('a tree (#710): only the side whose conditions hold, and each of its steps', async () => {
	// «Si en casa hay menos de 15 °C, enciende el termo una hora y avísame; si no, avísame que no hace falta».
	sensorsNow = [{ id: 's1', name: 'Salón', home: true, tempC: 13, at: new Date().toISOString() }];
	const notice = (text: string) => ({
		to: 'yo' as const,
		userIds: [],
		names: [],
		text,
		level: 'normal' as const
	});
	const base = errand(fromNow(-2));
	const tree = {
		...base,
		spec: {
			when: base.spec.when,
			once: true,
			nodes: [
				{
					id: 'p1',
					said: 'si en casa hay menos de 15 °C',
					if: [
						{
							kind: 'temperatura' as const,
							words: [],
							negate: false,
							temperature: { sensorId: null, name: null, below: true, degrees: 15 }
						}
					],
					then: 'p2',
					else: 'p4'
				},
				{
					id: 'p2',
					said: 'enciendo «Termo» 1 hora',
					do: {
						then: 'enchufe' as const,
						plug: { plugId: 'p1', name: 'Termo', on: true, minutes: 60 },
						notice: notice('')
					},
					next: 'p3'
				},
				{
					id: 'p3',
					said: 'te aviso',
					do: { then: 'avisar' as const, notice: notice('Termo encendido'), say: false },
					next: null
				},
				{
					id: 'p4',
					said: 'te aviso',
					do: { then: 'avisar' as const, notice: notice('No hace falta el termo'), say: false },
					next: null
				}
			]
		} satisfies RuleSpec
	};
	const [{ id }] = await db.insert(rule).values(tree).returning({ id: rule.id });
	await checkTimedRules('A');
	expect(switched).toEqual([{ id: 'p1', on: true, backAfterS: 3600 }]);
	expect(told.map((t) => t.title)).toEqual(['🔔 Termo encendido']);
	expect(told[0]!.body).toContain('en casa hay 13 °C, menos de 15 °C');
	expect((await ruleRow(id)).paused).toBe(true);
	// Warm: the other side.
	sensorsNow = [{ id: 's1', name: 'Salón', home: true, tempC: 20, at: new Date().toISOString() }];
	switched.length = 0;
	told.length = 0;
	await db.delete(rule);
	await db.insert(rule).values(tree);
	await checkTimedRules('A');
	expect(switched).toEqual([]);
	expect(told.map((t) => t.title)).toEqual(['🔔 No hace falta el termo']);
});

test('a question to the AI (#710): asked at its time with the rule, its answer deciding', async () => {
	const base = errand(fromNow(-2));
	const notice = { to: 'yo' as const, userIds: [], names: [], text: '', level: 'normal' as const };
	const asking = {
		...base,
		said: 'a esta hora pregunta cuántas duchas habrá hoy y si más de 2 enciende el termo',
		spec: {
			when: base.spec.when,
			once: true,
			nodes: [
				{
					id: 'p1',
					said: '',
					ask: {
						question: '¿Cuántas duchas hoy?',
						returns: 'numero' as const,
						choices: [],
						into: 'duchas'
					},
					next: 'p2'
				},
				{
					id: 'p2',
					said: '',
					if: [
						{
							kind: 'respuesta' as const,
							words: [],
							negate: false,
							answer: { name: 'duchas', compare: 'mas_de' as const, value: 2 }
						}
					],
					then: 'p3',
					else: null
				},
				{
					id: 'p3',
					said: '',
					do: { then: 'enchufe' as const, plug: base.spec.plug, notice },
					next: null
				}
			]
		} satisfies RuleSpec
	};
	aiAnswer = 4;
	const [{ id }] = await db.insert(rule).values(asking).returning({ id: rule.id });
	await checkTimedRules('A');
	expect(prompts).toHaveLength(1);
	expect(prompts[0]).toContain(`Regla: «${asking.said}».`);
	expect(prompts[0]).toContain('Pregunta: ¿Cuántas duchas hoy?');
	expect(switched).toEqual([{ id: 'p1', on: true, backAfterS: 3600 }]);
	expect((await ruleRow(id)).lastWhy).toContain('la IA contesta «4» a «¿Cuántas duchas hoy?»');
	// Two: not switched. An answer not a number: not switched either.
	for (const answer of [2, 'muchas']) {
		aiAnswer = answer;
		switched.length = 0;
		await db.delete(rule);
		await db.insert(rule).values(asking);
		await checkTimedRules('A');
		expect(switched).toEqual([]);
	}
});

test('`supervised` (#711): done only with a yes, while in time and if what it went through still holds', async () => {
	// «A esta hora, si en casa hay menos de 15 °C, avísame, y propónme encender el termo una hora».
	const fresh = () => [
		{ id: 's1', name: 'Salón', home: true, tempC: 13, at: new Date().toISOString() }
	];
	sensorsNow = fresh();
	const base = errand(fromNow(-2));
	const notice = (text: string) => ({
		to: 'yo' as const,
		userIds: [],
		names: [],
		text,
		level: 'normal' as const
	});
	const asked = {
		...base,
		spec: {
			when: base.spec.when,
			once: true,
			nodes: [
				{
					id: 'p1',
					said: '',
					if: [
						{
							kind: 'temperatura' as const,
							words: [],
							negate: false,
							temperature: { sensorId: null, name: null, below: true, degrees: 15 }
						}
					],
					then: 'p2',
					else: null
				},
				{
					id: 'p2',
					said: '',
					do: { then: 'avisar' as const, notice: notice('Hace frío'), say: false },
					next: 'p3'
				},
				{
					id: 'p3',
					said: '',
					do: {
						then: 'enchufe' as const,
						plug: base.spec.plug,
						notice: notice(''),
						supervised: true
					},
					next: null
				}
			]
		} satisfies RuleSpec
	};
	const offer = async () => {
		await db.delete(rule);
		offered.length = 0;
		switched.length = 0;
		await db.insert(rule).values(asked);
		await checkTimedRules('A');
		expect(offered).toHaveLength(1);
		// Kept as `tell` would have (it is faked here), and its id.
		await keepInInbox(wholeFamily('A'), ['ana'], offered[0]!.notice);
		const items = await listInbox(kitchen('A', 'ana'), 'ana');
		return items.find((n) => n.proposal?.type === 'plan')!;
	};

	// Reached: the notice at once; the plug only offered.
	let item = await offer();
	expect(told.map((t) => t.title)).toContain('🔔 Hace frío');
	expect(switched).toEqual([]);
	expect(offered[0]!.notice.title).toBe('✋ Encendería «Termo» 1 hora');
	expect(item.proposal).toMatchObject({
		type: 'plan',
		steps: [{ act: { then: 'enchufe', supervised: true } }],
		path: [{ ok: true }]
	});
	// Yes: done, and marked so.
	expect(await answerPlan(kitchen('A', 'ana'), 'ana', item.id, true)).toBeNull();
	expect(switched).toEqual([{ id: 'p1', on: true, backAfterS: 3600 }]);
	const after = (await listInbox(kitchen('A', 'ana'), 'ana')).find((n) => n.id === item.id)!;
	expect(after).toMatchObject({ title: '✓ Hecho', proposal: null });
	// Not twice.
	expect(await answerPlan(kitchen('A', 'ana'), 'ana', item.id, true)).toEqual({
		problem: 'Ya no está en tu Buzón.'
	});

	// No: nothing done.
	item = await offer();
	expect(await answerPlan(kitchen('A', 'ana'), 'ana', item.id, false)).toBeNull();
	expect(switched).toEqual([]);

	// Warm by now: what it went through no longer holds, so not done, and said why.
	item = await offer();
	sensorsNow = [{ ...fresh()[0]!, tempC: 20 }];
	const warm = await answerPlan(kitchen('A', 'ana'), 'ana', item.id, true);
	expect(warm?.problem).toStartWith('No lo hago: ya no es así: en casa hay 20 °C');
	expect(switched).toEqual([]);

	// Too late: not done.
	sensorsNow = fresh();
	item = await offer();
	await db
		.update(inbox)
		.set({
			proposal: {
				...(item.proposal as PlanProposal),
				until: new Date(Date.now() - 1000).toISOString()
			}
		})
		.where(eq(inbox.id, item.id));
	expect(await answerPlan(kitchen('A', 'ana'), 'ana', item.id, true)).toEqual({
		problem: 'Ha caducado: ya no vale.'
	});
	expect(switched).toEqual([]);
});

test('`expand` (#711): the AI writes its steps when reached; what it was not allowed, offered', async () => {
	const base = errand(fromNow(-2));
	plugsList = [{ id: 'p1', name: 'Termo', kind: 'termo' }];
	aiAnswer = 'key';
	const deciding = {
		...base,
		said: 'a esta hora piensa qué hace falta y avísame',
		spec: {
			when: base.spec.when,
			once: true,
			nodes: [
				{
					id: 'p1',
					said: 'pienso qué hace falta',
					expand: { prompt: '¿Hace falta algo?', allow: ['avisar' as const] },
					next: null
				}
			]
		} satisfies RuleSpec
	};
	pizcaAnswers.push(
		'not Pizca at all (',
		'notify("Saca la ropa")\nnotify("Y a Luis", to: :home)\nswitch_plug(name: "Termo", on: true, minutes: 60)'
	);
	const [{ id }] = await db.insert(rule).values(deciding).returning({ id: rule.id });
	await checkTimedRules('A');
	// Asked with the rule, what to think about and what it may do alone; once more, told why.
	expect(prompts[0]).toContain(`Regla: «${deciding.said}».`);
	expect(prompts[0]).toContain('En qué pensar: ¿Hace falta algo?');
	expect(prompts[0]).toContain('Puede hacer sola: notify;');
	expect(prompts[1]).toStartWith('Eso no es Pizca válido');
	// Its own notice, done; one to the whole house and the plug, not allowed: offered together.
	expect(told.map((t) => t.title)).toContain('🔔 Saca la ropa');
	expect(switched).toEqual([]);
	expect(offered).toHaveLength(1);
	expect(offered[0]!.notice.proposal).toMatchObject({
		type: 'plan',
		steps: [
			{ act: { then: 'avisar', supervised: true } },
			{ act: { then: 'enchufe', plug: { plugId: 'p1' }, supervised: true } }
		]
	});
	expect((await ruleRow(id)).lastWhy).toContain('la IA lo decide para «¿Hace falta algo?»');

	// A plug it does not have: not done; nothing to do: nothing.
	for (const answer of ['switch_plug(name: "Horno", on: true)', '# nada']) {
		await db.delete(rule);
		told.length = 0;
		offered.length = 0;
		pizcaAnswers.push(answer);
		await db.insert(rule).values({ ...deciding, said: `${deciding.said} (${answer})` });
		await checkTimedRules('A');
		expect(told).toEqual([]);
		expect(offered).toEqual([]);
	}
});

test('`begin` (#711, phase 4): a plug not connected tried again, only it; then its rescue; without one, the rest stops', async () => {
	const base = errand(fromNow(-2));
	const notice = (text: string) => ({
		to: 'yo' as const,
		userIds: [],
		names: [],
		text,
		level: 'normal' as const
	});
	const trying = (
		errors: ('desconectado' | 'no_deja')[],
		onFailure: 'parar' | 'seguir' = 'parar'
	) => ({
		...base,
		said: `enciende el termo; si no, avísame (${errors.join(', ')} ${onFailure})`,
		spec: {
			when: base.spec.when,
			once: true,
			nodes: [
				{
					id: 't',
					said: '',
					try: { body: 'a', rescue: 'r', errors, retry: 2, waitS: 0, onFailure },
					next: 'z'
				},
				{ id: 'a', said: '', do: { then: 'avisar' as const, notice: notice('Voy') }, next: 'b' },
				{
					id: 'b',
					said: '',
					do: { then: 'enchufe' as const, plug: base.spec.plug, notice: notice('') },
					next: null
				},
				{
					id: 'r',
					said: '',
					do: { then: 'avisar' as const, notice: notice('No he podido') },
					next: null
				},
				{
					id: 'z',
					said: '',
					do: { then: 'avisar' as const, notice: notice('Después') },
					next: null
				}
			]
		} satisfies RuleSpec
	});
	const titles = () => told.map((t) => t.title);
	const fire = async (r: ReturnType<typeof trying>) => {
		await db.delete(rule);
		told.length = 0;
		switched.length = 0;
		switchTries = 0;
		const [{ id }] = await db.insert(rule).values(r).returning({ id: rule.id });
		await checkTimedRules('A');
		return id;
	};

	// Back on the second try: switched; «Voy» told once, not again.
	plugAnswers.push('offline');
	await fire(trying(['desconectado']));
	expect(switchTries).toBe(2);
	expect(switched).toEqual([{ id: 'p1', on: true, backAfterS: 3600 }]);
	expect(titles()).toEqual(['🔔 Voy', '🔔 Después']);

	// Never: 1 + 2 tries, not told of the plug, its rescue instead, and on.
	plugAnswer = 'offline';
	const id = await fire(trying(['desconectado']));
	expect(switchTries).toBe(3);
	expect(titles()).toEqual(['🔔 Voy', '🔔 No he podido', '🔔 Después']);
	expect((await ruleRow(id)).lastWhy).toContain('no he podido: «Termo» no está conectado');

	// What it does not attend to (a padlock): told as always, and the rule stops there.
	plugAnswer = 'locked';
	const locked = await fire(trying(['desconectado']));
	expect(switchTries).toBe(1);
	expect(titles()).toEqual(['🔔 Voy', '🔌 No he podido encender «Termo»']);
	expect((await ruleRow(locked)).lastWhy).toContain('ha fallado y no sigo');

	// Without a `begin`, a plug that fails stops what comes after it.
	plugAnswer = 'offline';
	await fire({
		...base,
		said: 'enciende el termo y luego avísame',
		spec: {
			when: base.spec.when,
			once: true,
			nodes: [
				{
					id: 'b',
					said: '',
					do: { then: 'enchufe' as const, plug: base.spec.plug, notice: notice('') },
					next: 'z'
				},
				{
					id: 'z',
					said: '',
					do: { then: 'avisar' as const, notice: notice('Después') },
					next: null
				}
			]
		} satisfies RuleSpec
	} as ReturnType<typeof trying>);
	expect(titles()).toEqual(['🔌 No he podido encender «Termo»']);
});

test('a plug that cannot: whom it is for told why, and kept so', async () => {
	plugAnswer = 'locked';
	const [{ id }] = await db
		.insert(rule)
		.values(errand(fromNow(-1)))
		.returning({ id: rule.id });
	await checkTimedRules('A');
	expect(told).toEqual([
		{
			to: ['ana'],
			title: '🔌 No he podido encender «Termo»',
			body: expect.stringMatching(
				/^«Termo» tiene el candado puesto\. Era para: El .+ a las \d\d:\d\d: encenderé «Termo» 1 hora\.$/
			),
			url: '/reglas?ver=encargos'
		}
	]);
	expect((await ruleRow(id)).lastWhy).toContain(
		'pero no he podido: «Termo» tiene el candado puesto'
	);

	plugAnswer = 'offline';
	await db.delete(rule);
	await db.insert(rule).values(errand(fromNow(-1)));
	await checkTimedRules('A');
	expect(told.at(-1)?.body).toStartWith('«Termo» no está conectado.');
});

test('a condition that does not hold: tried again within the hour, then paused for good with why', async () => {
	const [{ id }] = await db
		.insert(rule)
		.values(errand(fromNow(-5), [{ kind: 'recuerdo', words: ['frio'], negate: false }]))
		.returning({ id: rule.id });
	await checkTimedRules('A');
	expect(switched).toEqual([]);
	let row = await ruleRow(id);
	expect(row.paused).toBe(false);
	expect(row.lastWhy).toBe('no se cumple: no recuerdo nada con «frio»');
	// It comes to hold within its hour: done then.
	memories.push('Hace frío en casa');
	await checkTimedRules('A');
	expect(switched).toHaveLength(1);

	// Gone by more than an hour without holding.
	await db.delete(rule);
	memories.length = 0;
	const [{ id: missed }] = await db
		.insert(rule)
		.values({
			...errand(fromNow(-90), [{ kind: 'recuerdo', words: ['frio'], negate: false }]),
			lastWhy: 'no se cumple: no recuerdo nada con «frio»'
		})
		.returning({ id: rule.id });
	await checkTimedRules('A');
	row = await ruleRow(missed);
	expect(row.paused).toBe(true);
	expect(row.lastFiredAt).toBeNull();
	expect(row.lastWhy).toBe('no recuerdo nada con «frio»');
	expect(switched).toHaveLength(1);
});

const COLD_AT_HOME: RuleSpec['conditions'] = [
	{
		kind: 'temperatura',
		words: [],
		negate: false,
		temperature: { sensorId: null, name: null, below: true, degrees: 15 }
	}
];
const readAgo = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

test('«si en casa hay menos de 15 grados» (#557): a recent reading under it switches the plug', async () => {
	sensorsNow = [{ id: 's1', name: 'Salón', home: true, tempC: 13.2, at: readAgo(25) }];
	const [{ id }] = await db
		.insert(rule)
		.values(errand(fromNow(-1), COLD_AT_HOME))
		.returning({ id: rule.id });
	await checkTimedRules('A');
	expect(switched).toEqual([{ id: 'p1', on: true, backAfterS: 3600 }]);
	expect((await ruleRow(id)).lastWhy).toContain('en casa hay 13,2 °C, menos de 15 °C');
});

test('a reading too old (#557): not switched, and when its hour is over, told to do it by hand', async () => {
	sensorsNow = [{ id: 's1', name: 'Salón', home: true, tempC: 13.2, at: readAgo(4 * 60) }];
	const [{ id }] = await db
		.insert(rule)
		.values(errand(fromNow(-3), COLD_AT_HOME))
		.returning({ id: rule.id });
	await checkTimedRules('A');
	expect(switched).toEqual([]);
	expect(told).toEqual([]);
	expect((await ruleRow(id)).lastWhy).toStartWith('sin saber: no sé la temperatura de casa');

	await db.delete(rule);
	await db.insert(rule).values({
		...errand(fromNow(-90), COLD_AT_HOME),
		lastWhy: 'sin saber: no sé la temperatura de casa: la última lectura de «Salón» es de hace 4 h'
	});
	await checkTimedRules('A');
	expect(switched).toEqual([]);
	expect(told).toEqual([
		{
			to: ['ana'],
			title: '🔌 No he encendido «Termo»',
			body: expect.stringMatching(
				/^No sé la temperatura de casa: la última lectura de «Salón» es de hace 4 h\. Era para: El .+: encenderé «Termo» 1 hora\. Si quieres, hazlo desde Enchufes\.$/
			),
			url: '/enchufes'
		}
	]);
});

test('warm enough (#557): not switched, and its hour over, paused quietly with why', async () => {
	sensorsNow = [{ id: 's1', name: 'Salón', home: true, tempC: 17, at: readAgo(10) }];
	await db.insert(rule).values(errand(fromNow(-2), COLD_AT_HOME));
	await checkTimedRules('A');
	expect(switched).toEqual([]);
	const [row] = await db.select().from(rule);
	expect(row!.lastWhy).toBe('no se cumple: en casa hay 17 °C, no menos de 15 °C');
	await db.update(rule).set({ spec: errand(fromNow(-90), COLD_AT_HOME).spec });
	await checkTimedRules('A');
	const [after] = await db.select().from(rule);
	expect(after!.paused).toBe(true);
	expect(after!.lastWhy).toBe('en casa hay 17 °C, no menos de 15 °C');
	expect(told).toEqual([]);
});

test('what it did and what did not hold (#557, phase 3): in the Buzón, quietly; with its day first', async () => {
	await db.insert(rule).values(errand(fromNow(-1)));
	await checkTimedRules('A');
	expect(told).toEqual([]);
	expect(kept).toEqual([
		{
			to: ['ana'],
			title: '🔌 Encendido «Termo» 1 hora',
			body: expect.stringMatching(
				/^Porque son las .+\. Era para: El .+ a las \d\d:\d\d: encenderé «Termo» 1 hora\.$/
			)
		}
	]);
	kept.length = 0;
	await db.delete(rule);
	await db.insert(rule).values({
		...errand(fromNow(-90), COLD_AT_HOME),
		lastWhy: 'no se cumple: en casa hay 17 °C, no menos de 15 °C'
	});
	await checkTimedRules('A');
	expect(told).toEqual([]);
	expect(kept).toMatchObject([
		{
			title: '🔌 No he encendido «Termo»',
			body: expect.stringMatching(/^En casa hay 17 °C, no menos de 15 °C\. Era para: /)
		}
	]);
});

test('listed and moved (#557, phase 3): by their moment; moved, waiting afresh; a past moment refused', async () => {
	const ana = kitchen('A', 'ana');
	const later = fromNow(120);
	const sooner = fromNow(30);
	const [{ id: a }] = await db.insert(rule).values(errand(later)).returning({ id: rule.id });
	const [{ id: b }] = await db.insert(rule).values(errand(sooner)).returning({ id: rule.id });
	const [{ id: done }] = await db
		.insert(rule)
		.values({ ...errand(fromNow(-200)), paused: true, lastWhy: 'x', lastFiredAt: new Date() })
		.returning({ id: rule.id });
	// A rule that stays is no errand.
	await db.insert(rule).values({
		...errand(later),
		spec: {
			...errand(later).spec,
			when: { kind: 'cada_dia', words: [], minutesBefore: 0, time: '09:00' }
		}
	});
	let list = await listErrands(ana, 'ana');
	expect(list.coming.map((r) => r.id)).toEqual([b, a]);
	expect(list.past.map((r) => r.id)).toEqual([done]);
	// Another person of the family does not see hers.
	expect((await listErrands(kitchen('A', 'otro'), 'otro')).coming).toEqual([]);

	expect(await moveErrand(ana, 'ana', a, fromNow(-5).day, fromNow(-5).time)).toBe(
		'Esa hora ya ha pasado.'
	);
	expect(await moveErrand(ana, 'ana', a, 'mañana', '08:00')).toContain('Falta');
	expect(await moveErrand(ana, 'otro', a, later.day, later.time)).toBe('No hay ese encargo.');
	const soon = fromNow(10);
	expect(await moveErrand(ana, 'ana', done, soon.day, soon.time)).toBeNull();
	const again = await ruleRow(done);
	expect(again).toMatchObject({ paused: false, lastWhy: null, lastFiredAt: null, fired: [] });
	expect(again.spec.when).toMatchObject({ day: soon.day, time: soon.time });
	list = await listErrands(ana, 'ana');
	expect(list.coming.map((r) => r.id)).toEqual([done, b, a]);
});

test('past errands go after a week, the ones to come stay (#557, phase 3)', async () => {
	const old = momentOf(minutesOf(localDay(), '12:00') - 8 * 24 * 60);
	const recent = momentOf(minutesOf(localDay(), '12:00') - 2 * 24 * 60);
	await db
		.insert(rule)
		.values([
			{ ...errand(old), paused: true, lastWhy: 'x' },
			{ ...errand(recent), paused: true, lastWhy: 'y' },
			errand(fromNow(60))
		]);
	await checkTimedRules('A');
	const left = await db.select({ lastWhy: rule.lastWhy, paused: rule.paused }).from(rule);
	expect(left.map((r) => r.lastWhy).sort()).toEqual([null, 'y']);
});

test('an errand that pauses (#557): its pause put, or taken off with the long heat said; the padlock told', async () => {
	const pausing = (paused: boolean) => {
		const e = errand(fromNow(-1));
		return {
			...e,
			spec: { ...e.spec, plug: { ...e.spec.plug, on: false, minutes: null, pause: paused } }
		};
	};
	const [{ id }] = await db.insert(rule).values(pausing(true)).returning({ id: rule.id });
	await checkTimedRules('A');
	expect(pauses).toEqual([{ id: 'p1', paused: true }]);
	expect(switched).toEqual([]);
	expect((await ruleRow(id)).lastWhy).toMatch(/: puesto en pausa «Termo»$/);
	expect(kept.at(-1)?.title).toBe('🔌 Puesto en pausa «Termo»');

	await db.delete(rule);
	const [{ id: back }] = await db.insert(rule).values(pausing(false)).returning({ id: rule.id });
	await checkTimedRules('A');
	expect((await ruleRow(back)).lastWhy).toMatch(
		/: quitado la pausa de «Termo», y calienta 4 horas seguidas contra la legionela$/
	);

	await db.delete(rule);
	plugAnswer = 'locked';
	await db.insert(rule).values(pausing(true));
	await checkTimedRules('A');
	expect(told.at(-1)).toMatchObject({
		title: '🔌 No he podido poner en pausa «Termo»',
		body: expect.stringMatching(/^«Termo» tiene el candado puesto\./)
	});
});

test('paused and back by its number (#741, 3a): what it says, and only if they see it', async () => {
	const { setRulePaused } = await import('./rules.ts');
	const [{ id }] = await db
		.insert(rule)
		.values(errand(fromNow(60)))
		.returning({ id: rule.id });
	const k = kitchen('A', 'ana');
	expect(await setRulePaused(k, 'ana', id, true)).toBe('Encenderé «Termo» 1 hora.');
	expect((await ruleRow(id)).paused).toBe(true);
	expect(await setRulePaused(k, 'ana', id, false)).toBe('Encenderé «Termo» 1 hora.');
	expect((await ruleRow(id)).paused).toBe(false);
	expect(await setRulePaused(k, 'ana', id + 1000, true)).toBeNull();
});

test('a rule that pauses others (#741, 3b): a mode, said to the voice', async () => {
	const { onEvent } = await import('./rules.ts');
	const [{ id: termo }] = await db
		.insert(rule)
		.values(errand(fromNow(60)))
		.returning({ id: rule.id });
	const base = errand(fromNow(60));
	const [{ id: mode }] = await db
		.insert(rule)
		.values({
			...base,
			said: 'cuando diga que nos vamos de vacaciones, para la del termo',
			understood: 'Cuando digas que os vais de vacaciones, pausaré la del termo.',
			spec: {
				when: { kind: 'dicho', words: ['vacaciones'], minutesBefore: 0, time: null },
				nodes: [
					{
						id: 'p1',
						said: '',
						do: {
							then: 'pausar_reglas',
							rules: { ids: [termo], said: ['Encenderé «Termo» 1 hora.'] },
							notice: base.spec.notice,
							say: false
						},
						next: null
					}
				],
				once: false
			} satisfies RuleSpec
		})
		.returning({ id: rule.id });
	await onEvent(kitchen('A', 'ana'), 'dicho', 'nos vamos de vacaciones', 'ana');
	expect((await ruleRow(termo)).paused).toBe(true);
	expect((await ruleRow(mode)).paused).toBe(false);
});
