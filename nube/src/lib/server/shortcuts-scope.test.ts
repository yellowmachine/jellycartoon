import { beforeAll, expect, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql } from 'drizzle-orm';
import * as schema from './db/schema.ts';
import { shortcut, user } from './db/schema.ts';
import { userScope } from './family-scope.ts';
import { ShortcutProblem, shortcutsScope } from './shortcuts-scope.ts';
import { MAX_SHORTCUTS } from '#lib/shortcuts.ts';

/** A person's shortcuts (#691) on a real Postgres (PGlite), as the app's role: only theirs. */
const db = drizzle(new PGlite(), { schema });
const shortcuts = shortcutsScope(db, { role: 'app_user' });
const asUser = userScope(db, { role: 'app_user' });

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../drizzle` });
	await db.execute(sql`create role app_user nosuperuser nobypassrls`);
	await db.execute(sql`grant usage on schema public to app_user`);
	await db.execute(
		sql`grant select, insert, update, delete on all tables in schema public to app_user`
	);
	await db.execute(sql`grant usage, select on all sequences in schema public to app_user`);
	const at = new Date();
	await db.insert(user).values(
		['ana', 'luis', 'eva'].map((id) => ({
			id,
			name: id,
			email: `${id}@test.es`,
			createdAt: at,
			updatedAt: at
		}))
	);
});

test('pinned at the end, with its query; twice, once; only one’s own', async () => {
	await shortcuts.pin('ana', { path: '/enchufes/temperatura', name: ' Temperatura ' });
	await shortcuts.pin('ana', { path: '/enchufes/consumo?enchufe=3#arriba', name: 'Consumo' });
	await shortcuts.pin('ana', { path: '/enchufes/temperatura', name: 'Otra vez' });
	await shortcuts.pin('luis', { path: '/radio', name: 'Radio' });
	expect((await shortcuts.list('ana')).map(({ path, name }) => ({ path, name }))).toEqual([
		{ path: '/enchufes/temperatura', name: 'Temperatura' },
		{ path: '/enchufes/consumo?enchufe=3', name: 'Consumo' }
	]);
	// Postgres itself: Luis's transaction sees none of Ana's, even without asking by person.
	const seen = await asUser('luis', (tx) => tx.select().from(shortcut));
	expect(seen.map((s) => s.userId)).toEqual(['luis']);
});

test('not a page of Seilide to come back to: refused', async () => {
	for (const path of ['https://otro.es/', '//otro.es/x', '/', '/api/accesos', '/logout', 'radio'])
		await expect(shortcuts.pin('ana', { path, name: 'X' })).rejects.toBeInstanceOf(ShortcutProblem);
	await expect(shortcuts.pin('ana', { path: '/radio', name: '  ' })).rejects.toBeInstanceOf(
		ShortcutProblem
	);
});

test('moved, renamed and removed; someone else’s, untouched', async () => {
	await shortcuts.pin('ana', { path: '/agenda', name: 'Agenda' });
	const [temp, consumo, agenda] = await shortcuts.list('ana');
	await shortcuts.move('ana', agenda!.id, -1);
	await shortcuts.move('ana', temp!.id, -1);
	expect((await shortcuts.list('ana')).map((s) => s.name)).toEqual([
		'Temperatura',
		'Agenda',
		'Consumo'
	]);
	const [radio] = await shortcuts.list('luis');
	await shortcuts.rename('ana', consumo!.id, 'Lavadora');
	await shortcuts.rename('ana', radio!.id, 'Mía');
	await shortcuts.remove('ana', radio!.id);
	expect((await shortcuts.list('ana')).map((s) => s.name)).toEqual([
		'Temperatura',
		'Agenda',
		'Lavadora'
	]);
	expect(await shortcuts.list('luis')).toEqual([
		{ id: radio!.id, path: '/radio', name: 'Radio', icon: null }
	]);
	// Not a number (a form sent by hand): nothing, not an error.
	await shortcuts.remove('ana', Number('x'));
	await shortcuts.move('ana', Number(''), 1);
	await shortcuts.remove('ana', agenda!.id);
	expect((await shortcuts.list('ana')).map((s) => s.name)).toEqual(['Temperatura', 'Lavadora']);
});

test('its own picture (a station’s logo): only an https address', async () => {
	const cope = await shortcuts.pin('luis', {
		path: '/radio/cope',
		name: 'COPE',
		icon: 'https://www.cope.es/logo.png'
	});
	const plain = await shortcuts.pin('luis', {
		path: '/radio/cadena-ser',
		name: 'SER',
		icon: 'javascript:alert(1)'
	});
	expect([cope.icon, plain.icon]).toEqual(['https://www.cope.es/logo.png', null]);
});

test(`at most ${MAX_SHORTCUTS}`, async () => {
	for (let i = 0; i < MAX_SHORTCUTS; i++)
		await shortcuts.pin('eva', { path: `/agenda?dia=${i}`, name: `Día ${i}` });
	await expect(shortcuts.pin('eva', { path: '/radio', name: 'Radio' })).rejects.toBeInstanceOf(
		ShortcutProblem
	);
});
