import { beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql } from 'drizzle-orm';
import { localDay, localTime } from 'comun/agenda.ts';
import * as schema from './db/schema.ts';
import { family, rule, user } from './db/schema.ts';
import type { RuleSpec } from '#lib/rules.ts';
import { minutesOf, momentOf } from './rule-check.ts';
import { testKitchens } from './test-kitchens.ts';
import { appRole } from './test-roles.ts';

/**
 * «Ahora mismo» (#666) on a real Postgres (PGlite) as the app's role: what a rule deduced and still
 * holds, with the rules waiting on it and what they would do in the rest of today, as the server
 * would. The memories, the notices and the rest of the family's world, faked.
 */

const db = drizzle(new PGlite(), { schema });
const { kitchen, wholeFamily } = testKitchens(db);

type Fact = {
	id: number;
	userId: string | null;
	text: string;
	because: string | null;
	ruleId: number | null;
	untilDay: string | null;
	updatedAt: Date;
};
let memories: Fact[] = [];

mock.module('#lib/server/plugs/hub.ts', () => ({
	PlugOffline: class extends Error {},
	PlugRefused: class extends Error {}
}));
mock.module('#lib/server/plugs/plugs.ts', () => ({
	askSatellite: async () => null,
	HEAT_MS: 4 * 3_600_000,
	setPausedIn: async () => ({ heats: false }),
	plugsOf: async () => [],
	switchIn: async () => true
}));
mock.module('#lib/server/plugs/cause.ts', () => ({
	expect: () => {},
	unexpect: () => {},
	satelliteSwitched: async () => {}
}));
mock.module('#lib/server/plugs/sensors.ts', () => ({ sensorsIn: async () => [] }));
mock.module('#lib/server/inbox.ts', () => ({
	keepQuietly: async () => {},
	tell: async () => {}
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
	openRouterKey: async () => null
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
	listMemories: async () => memories,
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

const { rulesNow } = await import('./rules.ts');

/** `minutes` from now on the wall's clock (negative, ago): its day and time. */
const fromNow = (minutes: number) => momentOf(minutesOf(localDay(), localTime()) + minutes);
/** Too near midnight, «in half an hour» is another day. */
const nearMidnight = localTime() > '23:20' || localTime() < '00:40';

const daily = (
	time: string,
	notice: string,
	conditions: RuleSpec['conditions'],
	extra: Partial<RuleSpec> = {}
) => ({
	familyId: 'A',
	userId: null,
	said: notice,
	understood: `Cada día a las ${time}: ${notice}`,
	spec: {
		when: { kind: 'cada_dia', words: [], minutesBefore: 0, time },
		conditions,
		then: 'avisar',
		notice: { to: 'casa', userIds: [], names: [], text: notice, level: 'normal' },
		once: false,
		say: false,
		...extra
	} satisfies RuleSpec
});
const ropa = (negate = false): RuleSpec['conditions'] => [
	{ kind: 'recuerdo', words: ['ropa'], negate }
];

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
	memories = [];
	await db.delete(rule);
});

test('nothing deduced: nothing to show, and nothing worked out', async () => {
	await db.insert(rule).values(daily('19:00', 'Recoge la ropa', ropa()));
	memories = [
		{
			id: 1,
			userId: null,
			text: 'Hay ropa tendida',
			because: null,
			ruleId: null,
			untilDay: null,
			updatedAt: new Date()
		}
	];
	// Said by someone, not deduced: Memoria shows it, not «Ahora mismo».
	expect(await rulesNow(kitchen('A', 'ana'), 'ana')).toEqual([]);
});

test.skipIf(nearMidnight)(
	'a fact deduced: why, until when, and what the rules waiting on it would do today',
	async () => {
		const [{ id: deducer }] = await db
			.insert(rule)
			.values({
				...daily('08:00', '', []),
				understood: 'Cuando termine la lavadora, hay ropa tendida.',
				spec: {
					...daily('08:00', '', []).spec,
					then: 'deducir',
					deduce: { text: 'Hay ropa tendida', days: 0 }
				}
			})
			.returning({ id: rule.id });
		const later = fromNow(30).time;
		const before = fromNow(-30).time;
		const [{ id: pickUp }] = await db
			.insert(rule)
			.values(daily(later, 'Recoge la ropa', ropa()))
			.returning({ id: rule.id });
		const [{ id: gone }] = await db
			.insert(rule)
			.values(daily(before, 'Mira la ropa', ropa()))
			.returning({ id: rule.id });
		// Not waiting on it: another memory, or the fact negated, or paused.
		await db
			.insert(rule)
			.values(daily(later, 'Riega', [{ kind: 'recuerdo', words: ['plantas'], negate: false }]));
		await db.insert(rule).values(daily(later, 'Tiende', ropa(true)));
		await db.insert(rule).values({ ...daily(later, 'Pausada', ropa()), paused: true });
		const at = new Date();
		memories = [
			{
				id: 7,
				userId: null,
				text: 'Hay ropa tendida',
				because: 'porque terminó la lavadora a las 12:40',
				ruleId: deducer,
				untilDay: localDay(),
				updatedAt: at
			}
		];
		const [fact, ...rest] = await rulesNow(kitchen('A', 'ana'), 'ana');
		expect(rest).toEqual([]);
		expect(fact).toMatchObject({
			id: 7,
			text: 'Hay ropa tendida',
			mine: false,
			rule: 'Cuando termine la lavadora, hay ropa tendida.',
			because: 'porque terminó la lavadora a las 12:40',
			since: { day: localDay(at), time: localTime(at) },
			until: localDay()
		});
		expect(fact!.comes).toEqual([
			{
				ruleId: pickUp,
				rule: `Cada día a las ${later}: Recoge la ropa`,
				at: later,
				said: expect.stringContaining('«Recoge la ropa». Porque son las')
			},
			{
				ruleId: gone,
				rule: `Cada día a las ${before}: Mira la ropa`,
				at: null,
				said: `Hoy ya no le toca: se mira cada día a las ${before}.`
			}
		]);
		expect(fact!.comes[0]!.said).toContain('recuerdo «Hay ropa tendida»');

		// Done today already: said, with why.
		await db
			.update(rule)
			.set({ lastFiredAt: at, lastWhy: `son las ${before}` })
			.where(sql`${rule.id} = ${gone}`);
		const [again] = await rulesNow(kitchen('A', 'ana'), 'ana');
		expect(again!.comes).toHaveLength(2);
		expect(again!.comes[0]).toEqual({
			ruleId: gone,
			rule: `Cada día a las ${before}: Mira la ropa`,
			at: localTime(at),
			said: `Ya lo hizo hoy: son las ${before}.`
		});
	}
);

test("a person's fact: only their rules wait on it", async () => {
	await db.insert(rule).values(daily('23:59', 'De la casa', ropa()));
	memories = [
		{
			id: 3,
			userId: 'ana',
			text: 'Hay ropa tendida',
			because: null,
			ruleId: 99,
			untilDay: null,
			updatedAt: new Date()
		}
	];
	const [fact] = await rulesNow(kitchen('A', 'ana'), 'ana');
	expect(fact).toMatchObject({ mine: true, rule: null, until: null, comes: [] });
});
