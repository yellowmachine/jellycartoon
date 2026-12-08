import { beforeAll, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { addDays, localDay } from 'comun/agenda.ts';
import * as schema from '#lib/server/db/schema.ts';
import { family } from '#lib/server/db/schema.ts';
import { familyOnlyScope } from '#lib/server/family-scope.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { appRole } from '../test-roles.ts';

/** «Hecha» (#600): each repetition on its own, once it has come; on PGlite as the app's role. */
const db = drizzle(new PGlite(), { schema });
const asFamily = familyOnlyScope(db, { role: 'app_user' });
const kitchen = (familyId: string): Kitchen => ({
	familyId,
	userId: null,
	run: (fn) => asFamily(familyId, fn)
});
mock.module('#lib/server/db/index.ts', () => ({ db }));
mock.module('#lib/server/inbox.ts', () => ({ tell: async () => {} }));
const { addEvent, agendaBetween, dayForVoice, setEventDone } = await import('./agenda.ts');

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../../drizzle` });
	await appRole(db);
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
});

test('marked and unmarked, only that day, not one to come nor another family’s', async () => {
	const k = kitchen('A');
	const today = localDay();
	const before = addDays(today, -7);
	const id = await addEvent(k, {
		title: 'Peluquería',
		notes: null,
		startDay: before,
		startTime: '10:00',
		endDay: null,
		endTime: null,
		repeat: { every: 'semana', days: [(new Date(`${before}T12:00:00Z`).getUTCDay() + 6) % 7] },
		remind: null,
		people: []
	});
	const days = async () => (await agendaBetween(k, before, today)).events[0]!.doneDays;
	expect(await setEventDone(k, id, before, true)).toEqual({ title: 'Peluquería' });
	expect(await setEventDone(k, id, before, true)).toBeNull();
	expect(await days()).toEqual([before]);
	// Not a day of it, one to come, another family's.
	expect(await setEventDone(k, id, addDays(before, 1), true)).toBeNull();
	expect(await setEventDone(k, id, addDays(today, 7), true)).toBeNull();
	expect(await setEventDone(kitchen('B'), id, today, true)).toBeNull();
	expect(await setEventDone(k, id, today, true)).not.toBeNull();
	expect(await setEventDone(k, id, before, false)).not.toBeNull();
	expect(await days()).toEqual([today]);
	expect(await setEventDone(k, id, before, false)).toBeNull();
});

test('read to answer about it (Preguntar, the voice): each one with its notice, 2026-12-08', async () => {
	const k = kitchen('B');
	const day = addDays(localDay(), 13);
	const event = (title: string, startTime: string | null, remind: 'hora' | 'dia' | null) =>
		addEvent(k, {
			title,
			notes: null,
			startDay: day,
			startTime,
			endDay: null,
			endTime: null,
			repeat: { every: null },
			remind,
			people: []
		});
	await event('Revisión del coche', '08:45', 'hora');
	await event('Recoger el solomillo', null, null);
	expect(await dayForVoice(k, day, null, true)).toEqual([
		'Recoger el solomillo · sin aviso',
		'08:45 Revisión del coche · aviso una hora antes'
	]);
	// Said aloud in the morning: as it was.
	expect(await dayForVoice(k, day)).toEqual(['Recoger el solomillo', '08:45 Revisión del coche']);
});
