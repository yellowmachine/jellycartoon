import { beforeAll, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { family, familyMember, plug, plugEnergy, plugSchedule, user } from '../db/schema.ts';
import { familyOnlyScope, familyScope, NoFamily } from '../family-scope.ts';
import type { Kitchen } from '../fridge.ts';

/**
 * Energía → Simulación's appliances on a real Postgres (PGlite): each plug of the family learned
 * from its hours, by its kind or as the family said, and none of another family's, nor a sensor;
 * and the simulations kept, each family its own.
 */
const db = drizzle(new PGlite(), { schema });
const asFamily = familyOnlyScope(db, { role: 'app_user' });
const withFamily = familyScope(db, { role: 'app_user' });
mock.module('../db/index.ts', () => ({ db }));
mock.module('../family.ts', () => ({ withFamily, asFamily, NoFamily }));
const { plugLoadsOf, setPlugLoad } = await import('./plug-loads.ts');
const { cleanQuery, deleteSimulation, saveSimulation, simulationsOf } =
	await import('./simulations.ts');

const kitchen = (familyId: string): Kitchen => ({
	familyId,
	userId: null,
	run: (fn) => asFamily(familyId, fn)
});

const HOUR = 3_600_000;
const now = Date.now();
/** Each of the last `n` days, at that UTC hour. */
const lastDays = (n: number, hour: number) =>
	Array.from({ length: n }, (_, i) => {
		const d = new Date(now - (i + 1) * 24 * HOUR);
		d.setUTCHours(hour, 0, 0, 0);
		return d;
	});

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../../drizzle` });
	await db.execute(sql`create role app_user nosuperuser nobypassrls`);
	await db.execute(sql`grant usage on schema public to app_user`);
	await db.execute(
		sql`grant select, insert, update, delete on all tables in schema public to app_user`
	);
	await db.execute(sql`grant usage on all sequences in schema public to app_user`);
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
	await db.insert(user).values(
		['ana', 'otro'].map((id) => ({
			id,
			name: id,
			email: `${id}@test.es`,
			createdAt: new Date(),
			updatedAt: new Date()
		}))
	);
	await db.insert(familyMember).values([
		{ userId: 'ana', familyId: 'A', role: 'admin' },
		{ userId: 'otro', familyId: 'B', role: 'admin' }
	]);
	const seen = new Date(now);
	await db.insert(plug).values([
		{ id: 't', familyId: 'A', name: 'Termo', kind: 'termo', hash: 'h1', lastSeenAt: seen },
		{ id: 'l', familyId: 'A', name: 'Lavadora', kind: 'lavadora', hash: 'h2', lastSeenAt: seen },
		{
			id: 'r',
			familyId: 'A',
			name: 'Radiador',
			kind: 'otro',
			load: 'repartible',
			hash: 'h3',
			lastSeenAt: seen
		},
		{ id: 's', familyId: 'A', name: 'Sensor', kind: 'otro', hash: 'h4', deviceId: 'shellyhtg3-1' },
		{ id: 'b', familyId: 'B', name: 'Otro termo', kind: 'termo', hash: 'h5', lastSeenAt: seen }
	]);
	await db.insert(plugEnergy).values([
		// The water heater, 30 days of 2 kWh at 19 UTC; one hour taken out as wrong.
		...lastDays(30, 19).map((hour) => ({ plugId: 't', familyId: 'A', hour, wh: 2000 })),
		{
			plugId: 't',
			familyId: 'A',
			hour: new Date(now - 40 * 24 * HOUR),
			wh: 0,
			rawWh: 90_000,
			mark: 'sin_dato' as const
		},
		// The washing machine, 5 days: still learning.
		...lastDays(5, 18).map((hour) => ({ plugId: 'l', familyId: 'A', hour, wh: 800 })),
		...lastDays(20, 7).map((hour) => ({ plugId: 'r', familyId: 'A', hour, wh: 1000 })),
		...lastDays(30, 19).map((hour) => ({ plugId: 'b', familyId: 'B', hour, wh: 1500 }))
	]);
	await db
		.insert(plugSchedule)
		.values({ plugId: 't', familyId: 'A', days: [1, 2, 3, 4, 5], start: '18:00', end: '21:00' });
});

test('the family’s plugs, learned: by kind or as said; none of another, nor a sensor', async () => {
	const plugs = await plugLoadsOf(kitchen('A'));
	expect(plugs.map((p) => p.id)).toEqual(['t', 'l', 'r']);
	const [termo, lavadora, radiador] = plugs;
	expect(termo).toMatchObject({ load: 'repartible', chosen: null, learning: false });
	// The «sin dato» hour does not start its days earlier.
	expect(termo!.learned!.days).toBeLessThanOrEqual(31);
	expect(termo!.yearKwh).toBeGreaterThan(600);
	expect(termo!.learned!.maxKw).toBe(2);
	expect(termo!.proposal).toMatchObject({ kind: 'horario', end: '08:00' });
	expect(termo!.schedules).toEqual(['L a V, de 18:00 a 21:00']);
	expect(lavadora).toMatchObject({ load: 'ciclo', learning: true });
	expect(radiador).toMatchObject({ load: 'repartible', chosen: 'repartible' });
	expect((await plugLoadsOf(kitchen('B'))).map((p) => p.id)).toEqual(['b']);
});

test('how a plug moves, as said: only the family’s own', async () => {
	expect(await setPlugLoad('ana', 'l', 'fijo')).toBe(true);
	expect((await plugLoadsOf(kitchen('A'))).find((p) => p.id === 'l')).toMatchObject({
		chosen: 'fijo',
		load: 'fijo'
	});
	expect(await setPlugLoad('ana', 'l', null)).toBe(true);
	expect(await setPlugLoad('otro', 'l', 'fijo')).toBe(false);
});

test('a simulation kept: only the page’s fields, the family’s, and forgotten', async () => {
	expect(cleanQuery('?a_tipo=fijo&a_precio=0,12&aparato=t&aparato=l&x=1&mover=&b_nada=2')).toBe(
		'a_tipo=fijo&a_precio=0%2C12&aparato=t&aparato=l'
	);
	expect(await saveSimulation('ana', '  ', 'a_tipo=fijo')).toEqual({ problem: 'Ponle un nombre' });
	expect(await saveSimulation('ana', 'Nada', 'x=1')).toMatchObject({ problem: expect.any(String) });
	const done = await saveSimulation('ana', 'Termo de noche', '?aparato=t&mover=20');
	const id = 'id' in done ? done.id : 0;
	expect(id).toBeGreaterThan(0);
	expect(await simulationsOf(kitchen('A'))).toEqual([
		{ id: id, name: 'Termo de noche', query: 'aparato=t&mover=20' }
	]);
	expect(await simulationsOf(kitchen('B'))).toEqual([]);
	// Saved again with its name (case aside): written over, not a second one; in another family, its own.
	expect(await saveSimulation('ana', 'termo de  noche', '?aparato=t&mover=40')).toEqual({
		id,
		replaced: true
	});
	expect(await simulationsOf(kitchen('A'))).toEqual([
		{ id, name: 'termo de noche', query: 'aparato=t&mover=40' }
	]);
	expect(await saveSimulation('otro', 'Termo de noche', '?mover=10')).toMatchObject({
		replaced: false
	});
	await deleteSimulation('otro', id);
	expect(await simulationsOf(kitchen('A'))).toHaveLength(1);
	await deleteSimulation('ana', id);
	expect(await simulationsOf(kitchen('A'))).toEqual([]);
});
