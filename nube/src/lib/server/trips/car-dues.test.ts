import { beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '#lib/server/db/schema.ts';
import { car, family, familyMember, user } from '#lib/server/db/schema.ts';
import { familyOnlyScope } from '#lib/server/family-scope.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { appRole } from '../test-roles.ts';

/** A car's dates told once each, to the grown-ups (#798); on PGlite as the app's role. */
const db = drizzle(new PGlite(), { schema });
const asFamily = familyOnlyScope(db, { role: 'app_user' });
const kitchen = (familyId: string): Kitchen => ({
	familyId,
	userId: null,
	run: (fn) => asFamily(familyId, fn)
});
let told: { to: string[]; title: string; url: string }[] = [];
mock.module('#lib/server/db/index.ts', () => ({ db }));
mock.module('#lib/server/inbox.ts', () => ({
	tell: async (_: string, to: string[], n: { title: string; url: string }) =>
		void told.push({ to: to.toSorted(), title: n.title, url: n.url })
}));
const { duesBetween, renewInsurance, sendCarDues, setItv } = await import('./car-dues.ts');

const A = kitchen('A');
let id: number;

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../../drizzle` });
	await appRole(db);
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
	const people = [
		['ana', 'admin'],
		['luis', 'member'],
		['nico', 'peque']
	] as const;
	await db
		.insert(user)
		.values(
			people.map(([id]) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date() }))
		);
	await db.insert(familyMember).values(
		people.map(([userId, role]) => ({
			familyId: 'A',
			userId,
			role: role as (typeof familyMember.$inferInsert)['role']
		}))
	);
	const [row] = await db
		.insert(car)
		.values({ familyId: 'A', name: 'El Seat', insuredUntil: '2027-03-14', itvUntil: '2027-05-02' })
		.returning({ id: car.id });
	id = row!.id;
});
beforeEach(() => (told = []));

test('each stage once, to the grown-ups, though asked again', async () => {
	await sendCarDues(A, '2027-01-27');
	expect(told).toEqual([]);
	await sendCarDues(A, '2027-01-28');
	await sendCarDues(A, '2027-01-28');
	await sendCarDues(kitchen('B'), '2027-01-28');
	expect(told).toEqual([
		{
			to: ['ana', 'luis'],
			title: '🚗 Vence el seguro de El Seat en 45 días',
			url: '/ajustes?seccion=familia#coches'
		}
	]);
	await sendCarDues(A, '2027-03-07');
	expect(told).toHaveLength(2);
	// The ITV on its own, without touching what was told of the insurance.
	await sendCarDues(A, '2027-04-02');
	await sendCarDues(A, '2027-04-03');
	expect(told.map((t) => t.title).slice(2)).toEqual(['🚗 Vence la ITV de El Seat en 30 días']);
});

test('in the Agenda, on its day, only the family’s', async () => {
	expect(await duesBetween(A, '2027-03-08', '2027-03-14')).toMatchObject([{ kind: 'insurance' }]);
	expect(await duesBetween(A, '2027-03-15', '2027-03-21')).toEqual([]);
	expect(await duesBetween(kitchen('B'), '2027-03-08', '2027-03-14')).toEqual([]);
});

test('renewed: a year more, once; its notices start again; not another family’s', async () => {
	const dates = async () => {
		const [row] = await db.select().from(car).where(eq(car.id, id));
		return [row!.insuredUntil, row!.itvUntil];
	};
	await renewInsurance(kitchen('B'), id, '2027-03-14');
	await setItv(kitchen('B'), id, '2030-01-01');
	expect(await dates()).toEqual(['2027-03-14', '2027-05-02']);
	await renewInsurance(A, id, '2027-03-14');
	await renewInsurance(A, id, '2027-03-14');
	await setItv(A, id, '2028-05-02');
	expect(await dates()).toEqual(['2028-03-14', '2028-05-02']);
	await sendCarDues(A, '2028-02-01');
	expect(told.map((t) => t.title)).toEqual(['🚗 Vence el seguro de El Seat en 42 días']);
});
