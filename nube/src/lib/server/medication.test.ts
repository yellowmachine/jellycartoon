import { afterAll, beforeAll, describe, expect, mock, setSystemTime, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql } from 'drizzle-orm';
import * as schema from './db/schema.ts';
import { family, familyMember, familyPerson, kidGuardian, user } from './db/schema.ts';
import { familyOnlyScope, familyScope } from './family-scope.ts';
import type { Kitchen } from './fridge.ts';
import { localDay, localTime } from 'comun/agenda.ts';
import type { MedicationInput } from 'comun/medication.ts';
import { appRole } from './test-roles.ts';

/**
 * The family's medication (#308), on a real Postgres (PGlite) as the app's role: saved, marked,
 * and each dose's notice, once, to the right phones (faked).
 */
// At noon, whenever it runs: late at night, the 22:00 dose saved below would be due as well.
setSystemTime(new Date(2026, 10, 5, 12, 0));
afterAll(() => void setSystemTime());

const db = drizzle(new PGlite(), { schema });
const withFamily = familyScope(db, { role: 'app_user' });
const asFamily = familyOnlyScope(db, { role: 'app_user' });
const told: {
	to: string[];
	title: string;
	body: string;
	url?: string;
	actions?: { title: string; post: string }[];
}[] = [];
mock.module('#lib/server/push.ts', () => ({
	notify: async (_: string, to: string[], m: { title: string; body: string }) =>
		void told.push({ to, ...m })
}));
// Their inbox (#331) tells the phones: faked as they are.
mock.module('#lib/server/inbox.ts', () => ({
	tell: async (_: string, to: string[], m: { title: string; body: string }) =>
		void told.push({ to, ...m })
}));

const {
	doseRuleLink,
	consentedPeople,
	deleteMedication,
	dosesFor,
	giveConsent,
	listMedication,
	markDose,
	pendingDosesOf,
	saveMedication,
	sendDueDoses,
	toldFor
} = await import('./medication.ts');

const kitchen = (userId: string): Kitchen => ({
	familyId: 'A',
	userId,
	run: (fn) => withFamily(userId, (tx) => fn(tx))
});
const ana = kitchen('ana');
const house: Kitchen = { familyId: 'A', userId: null, run: (fn) => asFamily('A', fn) };

const account = (id: string) => ({
	id,
	name: { ana: 'Ana', lucia: 'Lucía' }[id] ?? id,
	email: `${id}@test.es`,
	createdAt: new Date(),
	updatedAt: new Date()
});

const people: Record<string, string> = {};
const today = localDay();

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../drizzle` });
	await appRole(db);
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
	await db.insert(user).values(['ana', 'pepe', 'lucia', 'otro'].map(account));
	await db.insert(familyMember).values([
		{ userId: 'ana', familyId: 'A', role: 'admin' },
		{ userId: 'pepe', familyId: 'A', role: 'member' },
		{ userId: 'lucia', familyId: 'A', role: 'peque' },
		{ userId: 'otro', familyId: 'B', role: 'admin' }
	]);
	await db.insert(kidGuardian).values({ familyId: 'A', kidId: 'lucia', guardianId: 'ana' });
	const rows = await db
		.insert(familyPerson)
		.values([
			{ familyId: 'A', userId: 'ana', name: 'Ana' },
			{ familyId: 'A', userId: 'lucia', name: 'Lucía' },
			{ familyId: 'A', name: 'Bebé' },
			{ familyId: 'B', userId: 'otro', name: 'Otro' }
		])
		.returning();
	for (const r of rows) people[r.name] = String(r.id);
});

const pill = (personId: string, times: string[]): MedicationInput => ({
	personId,
	name: 'Sintrom',
	dose: '½ pastilla',
	times,
	doses: [],
	days: [],
	startDay: today,
	endDay: null
});

describe('medication', () => {
	test('only for a person of its own family', async () => {
		expect(await saveMedication(ana, null, pill(people.Otro!, ['08:00']), true)).toBeNull();
		expect(
			await saveMedication(ana, null, pill(people.Ana!, ['08:00', '22:00']), true)
		).toBeNumber();
		expect(await listMedication(kitchen('otro'))).toEqual([]);
	});

	test("a grown-up's to their phone; a child's to its adults, or to every grown-up", async () => {
		expect(await toldFor(house, Number(people.Ana))).toEqual(['ana']);
		expect(await toldFor(house, Number(people['Lucía']))).toEqual(['ana']);
		expect((await toldFor(house, Number(people['Bebé']))).sort()).toEqual(['ana', 'pepe']);
	});

	test('marked, and not again', async () => {
		const [m] = await listMedication(ana, Number(people.Ana));
		expect(await markDose(ana, m!.id, today, '09:00', true)).toBe(false);
		expect(await markDose(ana, m!.id, today, '08:00', true)).toBe(true);
		const [first, second] = await dosesFor(ana, [m!], today);
		expect(first).toMatchObject({ time: '08:00', takenBy: 'Ana' });
		expect(first!.takenAt).toMatch(/^\d\d:\d\d$/);
		expect(second).toMatchObject({ time: '22:00', takenAt: null });
		await markDose(ana, m!.id, today, '08:00', false);
		const [again] = await dosesFor(ana, [m!], today);
		expect(again!.takenAt).toBeNull();
	});

	test("one notice for a person's doses at a time, once; none if already marked", async () => {
		const now = localTime();
		const id = (await saveMedication(
			ana,
			null,
			{
				...pill(people['Lucía']!, [now]),
				name: 'Dalsy',
				dose: '5 ml'
			},
			true
		)) as number;
		const other = (await saveMedication(
			ana,
			null,
			{
				...pill(people['Lucía']!, [now]),
				name: 'Apiretal',
				dose: null
			},
			true
		)) as number;
		const early = (await saveMedication(
			ana,
			null,
			{ ...pill(people.Ana!, [now]), name: 'Hierro' },
			true
		)) as number;
		await markDose(ana, early!, today, now, true);
		told.length = 0;
		await sendDueDoses(house);
		await sendDueDoses(house);
		expect(told).toHaveLength(1);
		expect(told[0]).toMatchObject({
			to: ['ana'],
			title: `💊 Lucía, ${now}`,
			body: 'Dalsy (5 ml) · Apiretal'
		});
		expect(told[0]!.actions?.[0]).toMatchObject({
			title: 'Tomar',
			post: `/api/medicacion/tomada?dia=${today}&hora=${encodeURIComponent(now)}&id=${id}&id=${other}`
		});
		// Touched, Medicación marks that dose as it opens: the same one.
		expect(told[0]!.url).toBe(
			`/agenda/medicacion?persona=${people['Lucía']}&dia=${today}&hora=${encodeURIComponent(now)}&id=${id}&id=${other}`
		);
	});

	test("a rule's notice of a dose not marked: the dose to mark, only if all it goes to are told of it", async () => {
		const id = (await saveMedication(
			ana,
			null,
			{
				...pill(people['Bebé']!, ['13:00']),
				name: 'Vitamina D'
			},
			true
		)) as number;
		const key = `toma:${people['Bebé']}:13:00:${today}`;
		expect(await doseRuleLink(house, key, ['ana', 'pepe'])).toBe(
			`/agenda/medicacion?persona=${people['Bebé']}&dia=${today}&hora=13%3A00&id=${id}`
		);
		// Told to another (a kid, not told of the dose): only to see it there.
		expect(await doseRuleLink(house, key, ['ana', 'lucia'])).toBe(
			`/agenda/medicacion?persona=${people['Bebé']}`
		);
		// Not a dose's, or no dose at that time.
		expect(await doseRuleLink(house, `agenda:1:${today}`, ['ana'])).toBeNull();
		expect(await doseRuleLink(house, `toma:${people['Bebé']}:14:00:${today}`, ['ana'])).toBe(
			`/agenda/medicacion?persona=${people['Bebé']}`
		);
		await db.delete(schema.medication).where(sql`id = ${id}`);
	});

	test('each time its own dose; what was taken stays as it was', async () => {
		const input: MedicationInput = {
			...pill(people.Ana!, ['09:00', '21:00']),
			name: 'Equis',
			dose: '1 pastilla',
			doses: ['', '2 pastillas']
		};
		const id = (await saveMedication(ana, null, input, true)) as number;
		const doses = async () => {
			const m = (await listMedication(ana)).find((m) => m.id === id)!;
			return (await dosesFor(ana, [m], today)).map((d) => d.dose);
		};
		expect(await doses()).toEqual(['1 pastilla', '2 pastillas']);
		await markDose(ana, id, today, '09:00', true);
		await saveMedication(ana, id, { ...input, dose: '3 pastillas', doses: [] }, true);
		expect(await doses()).toEqual(['1 pastilla', '3 pastillas']);
		await markDose(ana, id, today, '09:00', false);
		expect(await doses()).toEqual(['3 pastillas', '3 pastillas']);
		// Its notice says how much at that time.
		const now = localTime();
		await saveMedication(
			ana,
			id,
			{
				...input,
				times: [now, '21:00'],
				doses: ['4 pastillas', '']
			},
			true
		);
		told.length = 0;
		await sendDueDoses(house);
		expect(told.map((t) => t.body)).toEqual(['Equis (4 pastillas)']);
		await db.delete(schema.medication).where(sql`id = ${id}`);
	});

	test("the home page's: only what is told to each grown-up, not taken yet", async () => {
		await saveMedication(
			ana,
			null,
			{ ...pill(people['Bebé']!, ['23:59']), name: 'Vitamina D' },
			true
		);
		const of = async (userId: string) =>
			(await pendingDosesOf(kitchen(userId), userId)).map((d) => `${d.name} ${d.time}`);
		// Ana: her Sintrom's 08:00 and 22:00 (not her Hierro, taken), Lucía's Dalsy, the baby's.
		expect(await of('ana')).toEqual(
			expect.arrayContaining(['Sintrom 08:00', 'Sintrom 22:00', 'Vitamina D 23:59'])
		);
		expect((await of('ana')).some((d) => d.startsWith('Dalsy'))).toBe(true);
		expect((await of('ana')).some((d) => d.startsWith('Hierro'))).toBe(false);
		// Pepe: only the baby's, who has no adults of its own.
		expect(await of('pepe')).toEqual(['Vitamina D 23:59']);
	});
});

describe('consent, as it is health data', () => {
	const luis = async (name: string) => {
		const [row] = await db.insert(familyPerson).values({ familyId: 'A', name }).returning();
		return String(row!.id);
	};

	test('asked the first time for each person, and again once all of theirs is gone', async () => {
		const who = await luis('Luis');
		expect(await saveMedication(ana, null, pill(who, ['08:00']), false)).toBe('consent');
		expect(await listMedication(ana, Number(who))).toEqual([]);
		const first = await saveMedication(ana, null, pill(who, ['08:00']), true);
		const second = await saveMedication(ana, null, pill(who, ['09:00']), false);
		expect(second).toBeNumber();
		expect(await consentedPeople(ana)).toContain(who);
		// The first gone, the second has it still.
		await deleteMedication(ana, first as number);
		expect(await saveMedication(ana, second as number, pill(who, ['10:00']), false)).toBe(
			second as number
		);
		// Changed to be another's: theirs to ask.
		const other = await luis('Eva');
		expect(await saveMedication(ana, second as number, pill(other, ['10:00']), false)).toBe(
			'consent'
		);
		await deleteMedication(ana, second as number);
		expect(await consentedPeople(ana)).not.toContain(who);
		expect(await saveMedication(ana, null, pill(who, ['08:00']), false)).toBe('consent');
	});

	test('what was there before is kept without it, until given; never for another family', async () => {
		const who = Number(await luis('Abuelo'));
		const old = { familyId: 'A', personId: who, times: ['08:00'], startDay: today };
		await db.insert(schema.medication).values([
			{ ...old, name: 'Hierro' },
			{ ...old, name: 'Calcio' }
		]);
		expect(await listMedication(ana, who)).toHaveLength(2);
		expect(await giveConsent(kitchen('otro'), who)).toBe(false);
		expect(await consentedPeople(ana)).not.toContain(String(who));
		expect(await giveConsent(ana, who)).toBe(true);
		const rows = (await db.select().from(schema.medication)).filter((m) => m.personId === who);
		expect(rows.map((r) => r.consentBy)).toEqual(['ana', 'ana']);
		expect(await giveConsent(ana, Number(await luis('Sin nada')))).toBe(false);
	});
});
