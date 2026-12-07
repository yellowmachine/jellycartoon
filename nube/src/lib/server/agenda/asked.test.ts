import { beforeAll, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { addDays, dayName, localDay, MAX_NOTES, type EventInput } from 'comun/agenda.ts';
import * as schema from '#lib/server/db/schema.ts';
import { family } from '#lib/server/db/schema.ts';
import { familyOnlyScope } from '#lib/server/family-scope.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { appRole } from '../test-roles.ts';

/** Coming home (#734): today's that are over, asked about once; and how it went, in its notes. */
const db = drizzle(new PGlite(), { schema });
const asFamily = familyOnlyScope(db, { role: 'app_user' });
const kitchen = (familyId: string): Kitchen => ({
	familyId,
	userId: null,
	run: (fn) => asFamily(familyId, fn)
});
mock.module('#lib/server/db/index.ts', () => ({ db }));
mock.module('#lib/server/inbox.ts', () => ({ tell: async () => {} }));
const { addEvent, addEventNote, addPerson, agendaBetween, agendaPeople, endedToAsk } =
	await import('./agenda.ts');

const today = localDay();
const [y, m, d] = today.split('-').map(Number);
const at = (h: number, min = 0) => new Date(y!, m! - 1, d!, h, min);

const event = (input: Partial<EventInput> & { title: string }): EventInput => ({
	notes: null,
	startDay: today,
	startTime: null,
	endDay: null,
	endTime: null,
	repeat: { every: null },
	remind: null,
	people: [],
	...input
});

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../../drizzle` });
	await appRole(db);
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
});

test('over in the last hours, of who speaks or no one, once whatever the answer', async () => {
	const k = kitchen('A');
	await addPerson(k, 'Miguel', null);
	await addPerson(k, 'Lucía', null);
	const [miguel, lucia] = await agendaPeople(k);
	const medico = await addEvent(
		k,
		event({ title: 'Médico', startTime: '10:00', endTime: '10:45', people: [miguel!.id] })
	);
	await addEvent(k, event({ title: 'Inglés', startTime: '13:00', people: [lucia!.id] }));
	await addEvent(k, event({ title: 'Fontanero', startTime: '12:00', endTime: '13:00' }));
	// Too long ago (ended at 6:00, more than 8 hours before 15:00), not over yet, all day, yesterday.
	await addEvent(k, event({ title: 'Analítica', startTime: '05:00' }));
	await addEvent(k, event({ title: 'Cena', startTime: '20:00' }));
	await addEvent(k, event({ title: 'Fiesta del pueblo' }));
	await addEvent(k, event({ title: 'Dentista', startDay: addDays(today, -1), startTime: '14:00' }));

	const mine = await endedToAsk(k, Number(miguel!.id), at(15));
	expect(mine.map((e) => e.title)).toEqual(['Médico', 'Fontanero']);
	expect(mine[0]).toEqual({
		eventId: medico,
		title: 'Médico',
		startTime: '10:00',
		endTime: '10:45',
		who: 'Miguel'
	});
	// A satellite: everyone's, but not those already asked about.
	expect((await endedToAsk(k, null, at(15))).map((e) => [e.title, e.who])).toEqual([
		['Inglés', 'Lucía']
	]);
	expect(await endedToAsk(k, null, at(15, 30))).toEqual([]);
	// Another family's are not seen.
	expect(await endedToAsk(kitchen('B'), null, at(15))).toEqual([]);
});

test('how it went, added to its notes; with the day if it repeats; too long, not', async () => {
	const k = kitchen('A');
	const once = await addEvent(k, event({ title: 'Rehabilitación', notes: 'Llevar informe' }));
	expect(await addEventNote(k, once, 'Le han mandado análisis')).toEqual({
		title: 'Rehabilitación',
		full: false
	});
	const weekly = await addEvent(
		k,
		event({ title: 'Fisio', repeat: { every: 'semana', days: [0, 1, 2, 3, 4, 5, 6] } })
	);
	await addEventNote(k, weekly, 'Mejor de la rodilla', at(12));
	const notes = async () =>
		Object.fromEntries(
			(await agendaBetween(k, today, today)).events.map((e) => [e.title, e.notes])
		);
	const now = await notes();
	expect(now.Rehabilitación).toBe('Llevar informe\nLe han mandado análisis');
	expect(now.Fisio).toBe(`${dayName(today, true)}: Mejor de la rodilla`);
	expect(await addEventNote(k, once, 'x'.repeat(MAX_NOTES))).toEqual({
		title: 'Rehabilitación',
		full: true
	});
	expect((await notes()).Rehabilitación).toBe('Llevar informe\nLe han mandado análisis');
	expect(await addEventNote(k, 999999, 'nada')).toBeNull();
	expect(await addEventNote(kitchen('B'), once, 'de otra familia')).toBeNull();
});
