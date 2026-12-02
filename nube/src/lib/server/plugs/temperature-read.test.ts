import { beforeAll, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { family, plug, plugReading } from '../db/schema.ts';
import { familyOnlyScope, familyScope, NoFamily } from '../family-scope.ts';
import type { Kitchen } from '../fridge.ts';

/** Preguntar's read_temperature (#675) on a real Postgres (PGlite), as the app's role: only the family's. */
const db = drizzle(new PGlite(), { schema });
const asFamily = familyOnlyScope(db, { role: 'app_user' });
const withFamily = familyScope(db, { role: 'app_user' });
mock.module('../db/index.ts', () => ({ db }));
mock.module('../family.ts', () => ({ withFamily, asFamily, NoFamily }));
const { describeTemperature } = await import('./temperature-read.ts');
const kitchen = (familyId: string): Kitchen => ({
	familyId,
	userId: null,
	run: (fn) => asFamily(familyId, fn)
});
/** A moment of a day in Madrid (CET in January: UTC+1). */
const at = (day: string, hour: number, minute = 0) => {
	const [y, m, d] = day.split('-').map(Number) as [number, number, number];
	return new Date(Date.UTC(y, m - 1, d, hour - 1, minute));
};
/** Well after the readings: every hour of those days is past. */
const NOW = at('2026-01-03', 12);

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
	const sensor = (id: string, familyId: string, name: string, home = false) => ({
		id,
		familyId,
		name,
		kind: 'otro' as const,
		hash: `h${id}`,
		deviceId: `shellyhtg3-${id}`,
		home,
		createdAt: at('2026-01-01', 0)
	});
	await db
		.insert(plug)
		.values([
			sensor('s1', 'A', 'Salón', true),
			sensor('s2', 'A', 'Dormitorio'),
			{ id: 'p1', familyId: 'A', name: 'Termo', kind: 'termo', hash: 'hp1' },
			sensor('s3', 'B', 'Salón')
		]);
	await db.insert(plugReading).values([
		// The salon, the 1st: cold at 7:00, warm at 18:00; three readings in the 7:00 hour.
		{ plugId: 's1', familyId: 'A', at: at('2026-01-01', 7), tempC: 16, humidity: 60 },
		{ plugId: 's1', familyId: 'A', at: at('2026-01-01', 7, 10), tempC: 16.5, humidity: 60 },
		{ plugId: 's1', familyId: 'A', at: at('2026-01-01', 7, 20), tempC: 17, humidity: 60 },
		{ plugId: 's1', familyId: 'A', at: at('2026-01-01', 18), tempC: 22, humidity: 50, battery: 80 },
		// The last hour of the 2nd in Madrid, though the 2nd's 22:00 UTC.
		{ plugId: 's1', familyId: 'A', at: at('2026-01-02', 23, 30), tempC: 19, humidity: 55 },
		{ plugId: 's2', familyId: 'A', at: at('2026-01-01', 3), tempC: 15, humidity: 70 },
		{ plugId: 's3', familyId: 'B', at: at('2026-01-01', 7), tempC: 99, humidity: 1 }
	]);
});

test('one sensor by part of its name: lowest and highest with their hour, mean of the hours, humidity', async () => {
	const said = await describeTemperature(
		kitchen('A'),
		{ sensor: 'salon', from_day: '2026-01-01', to_day: '2026-01-02' },
		NOW
	);
	expect(said).toContain('Sensor «Salón» (el de la casa), del 2026-01-01 al 2026-01-02');
	// Mean of the hours: 7:00 averages 16,5, 18:00 is 22 → 19,25; not 17,875 of the readings.
	expect(said).toContain(
		'2026-01-01: 16 a 22 °C (media 19,3; mínima a las 07:00, máxima a las 18:00), humedad 50 a 60 % (media 55)'
	);
	expect(said).toContain('2026-01-02: 19 a 19 °C');
	expect(said).toContain('última lectura: 2026-01-02 23:30, 19 °C, 55 %');
	expect(said).toContain(
		'huecos de más de 3 h sin lecturas: del 2026-01-01 07:20 al 2026-01-01 18:00'
	);
	expect(said).not.toContain('Dormitorio');
	expect(said).not.toContain('99');
});

test('all the sensors, not the plugs, nor another family’s; a day without readings said so', async () => {
	const said = await describeTemperature(
		kitchen('A'),
		{ from_day: '2026-01-02', to_day: '2026-01-02' },
		NOW
	);
	expect(said).toContain('Sensor «Salón»');
	expect(said).toContain('Sensor «Dormitorio», del 2026-01-02');
	expect(said).toContain('2026-01-02: sin lecturas');
	expect(said).not.toContain('Termo');
	expect(await describeTemperature(kitchen('B'), { from_day: '2026-01-01' }, NOW)).toContain(
		'99 a 99 °C'
	);
});

test('by hours: a few days one by one, more as the usual day', async () => {
	const few = await describeTemperature(
		kitchen('A'),
		{ sensor: 'salón', from_day: '2026-01-01', detail: 'horas' },
		NOW
	);
	expect(few).toContain('2026-01-01: 0h – · ');
	expect(few).toContain('7h 16,5 °C 60 %');
	expect(few).toContain('18h 22 °C 50 %');
	const many = await describeTemperature(
		kitchen('A'),
		{ sensor: 'salón', from_day: '2026-01-01', to_day: '2026-01-10', detail: 'horas' },
		NOW
	);
	expect(many).toContain('el día típico');
	expect(many).toContain('23h 19 °C 55 %');
});

test('wrong days, too many, no such sensor', async () => {
	const k = kitchen('A');
	expect(await describeTemperature(k, {})).toBe('Faltan los días, AAAA-MM-DD.');
	expect(await describeTemperature(k, { from_day: '2026-01-01', to_day: '2026-06-01' })).toContain(
		'Como mucho 92 días'
	);
	expect(await describeTemperature(k, { sensor: 'garaje', from_day: '2026-01-01' })).toBe(
		'Ningún sensor se llama así. Los de la familia: Salón, Dormitorio.'
	);
});
