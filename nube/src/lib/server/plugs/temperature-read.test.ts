import { beforeAll, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { family, plug, plugReading } from '../db/schema.ts';
import { familyOnlyScope, familyScope, NoFamily } from '../family-scope.ts';
import type { Kitchen } from '../fridge.ts';
import { heatRuns } from '#lib/heat-runs.ts';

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

/**
 * The salon's real readings (#675, a Shelly H&T on batteries, UTC): setting it up on the 19th, a
 * quiet morning and the butane stove on the 24th, and the stove twice on the 30th. The owner
 * confirmed the three runs.
 */
const SALON: [string, number][] = [
	['2026-11-19T17:47:05', 19.1],
	['2026-11-19T17:49:22', 19.1],
	['2026-11-19T17:56:02', 20.4],
	['2026-11-19T18:12:03', 19.7],
	['2026-11-19T18:19:03', 19.2],
	['2026-11-19T18:47:02', 18.7],
	['2026-11-24T08:45:00', 13.5],
	['2026-11-24T10:46:00', 13.8],
	['2026-11-24T12:47:01', 13.8],
	['2026-11-24T14:48:03', 13.8],
	['2026-11-24T16:49:01', 13.8],
	['2026-11-24T17:35:11', 14.4],
	['2026-11-24T17:38:02', 14.9],
	['2026-11-24T17:42:03', 15.4],
	['2026-11-24T17:47:03', 16],
	['2026-11-24T17:53:02', 16.6],
	['2026-11-24T17:58:02', 17.1],
	['2026-11-24T18:05:02', 17.6],
	['2026-11-24T18:13:03', 18.2],
	['2026-11-24T18:24:02', 18.7],
	['2026-11-24T18:44:02', 18.2],
	['2026-11-24T18:49:02', 18],
	['2026-11-24T19:04:01', 17.4],
	['2026-11-24T19:30:02', 16.9],
	['2026-11-24T20:19:03', 16.4],
	['2026-11-24T20:50:01', 16.3],
	['2026-11-30T07:54:01', 10.9],
	['2026-11-30T09:55:00', 11.3],
	['2026-11-30T10:01:02', 12],
	['2026-11-30T10:07:02', 12.5],
	['2026-11-30T10:13:02', 13],
	['2026-11-30T10:21:03', 13.5],
	['2026-11-30T10:30:02', 14.1],
	['2026-11-30T10:54:02', 13.5],
	['2026-11-30T11:09:02', 13],
	['2026-11-30T11:33:02', 12.5],
	['2026-11-30T11:55:02', 12.3],
	['2026-11-30T13:56:01', 11.8],
	['2026-11-30T15:57:00', 11.4],
	['2026-11-30T17:58:00', 11.3],
	['2026-11-30T18:48:01', 11.9],
	['2026-11-30T18:52:03', 12.4],
	['2026-11-30T18:56:03', 12.9],
	['2026-11-30T19:01:03', 13.5],
	['2026-11-30T19:07:03', 14.1],
	['2026-11-30T19:13:02', 14.6],
	['2026-11-30T19:20:03', 15.1],
	['2026-11-30T19:28:02', 15.6],
	['2026-11-30T19:38:02', 16.2],
	['2026-11-30T19:48:02', 16.7],
	['2026-11-30T19:58:02', 17.1],
	['2026-11-30T20:13:02', 17.7],
	['2026-11-30T20:26:02', 17.1],
	['2026-11-30T20:33:02', 16.6],
	['2026-11-30T20:43:02', 16],
	['2026-11-30T20:55:03', 15.5],
	['2026-11-30T21:10:02', 14.9],
	['2026-11-30T21:29:02', 14.4]
];
const salon = SALON.map(([t, tempC]) => ({ at: new Date(`${t}Z`), tempC }));
/** A moment as Madrid says it: «2026-11-24 18:30». */
const madrid = (d: Date) => d.toLocaleString('sv-SE', { timeZone: 'Europe/Madrid' }).slice(0, 16);

test('the butane stove, from the real readings: the three runs, not the setting up nor the noon sun', () => {
	const runs = heatRuns(salon).map((r) => ({
		from: madrid(r.start),
		to: madrid(r.end),
		fromC: r.fromC,
		toC: r.toC,
		open: r.open
	}));
	expect(runs).toEqual([
		{ from: '2026-11-24 18:30', to: '2026-11-24 19:34', fromC: 13.8, toC: 18.7, open: false },
		{ from: '2026-11-30 10:50', to: '2026-11-30 11:40', fromC: 10.9, toC: 14.1, open: false },
		{ from: '2026-11-30 19:43', to: '2026-11-30 21:19', fromC: 11.3, toC: 17.7, open: false }
	]);
	// Going on still: the highest is the last reading, the end is it.
	const now = heatRuns(salon.slice(0, 16));
	expect(now.at(-1)).toMatchObject({ open: true, toC: 16.6 });
	expect(heatRuns([])).toEqual([]);
});

test('with «subidas», the runs and the total; none, said so', async () => {
	const none = await describeTemperature(
		kitchen('A'),
		{ sensor: 'salón', from_day: '2026-01-01', detail: 'subidas' },
		NOW
	);
	expect(none).toContain('subidas rápidas (calefacción encendida): ninguna.');
	expect(none).toContain('Una estufa que solo mantiene la temperatura');
});

test('with «subidas», what the AI is told of the real stove: each run, its length and the total', async () => {
	await db
		.insert(plugReading)
		.values(salon.map((r) => ({ plugId: 's3', familyId: 'B', at: r.at, tempC: r.tempC })));
	const said = await describeTemperature(
		kitchen('B'),
		{ from_day: '2026-11-24', to_day: '2026-11-30', detail: 'subidas' },
		new Date('2026-12-02T12:00:00Z')
	);
	expect(said).toContain('2026-11-24 18:30 → 19:34 (1 h 4 min), de 13,8 a 18,7 °C');
	expect(said).toContain('2026-11-30 10:50 → 11:40 (50 min), de 10,9 a 14,1 °C');
	expect(said).toContain('2026-11-30 19:43 → 21:19 (1 h 37 min), de 11,3 a 17,7 °C');
	expect(said).toContain('en total: 3 veces, 3 h 30 min, en 2 días.');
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
