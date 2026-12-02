import { beforeAll, describe, expect, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql } from 'drizzle-orm';
import * as schema from './db/schema.ts';
import { family, familyMember, user } from './db/schema.ts';
import { familyOnlyScope, familyScope, type AnyDb } from './family-scope.ts';

/**
 * Each person's rows inside their family (#682): what the schema calls «only theirs» is kept by the
 * app's queries alone today, as row-level security knows only families. These say what Postgres
 * itself must refuse once each table has its restrictive policy (phase 3 of #682).
 *
 * `test.failing` for a phase not in `CLOSED`: the hole is still there, so it passes by failing.
 * When a phase closes it, Bun reports it as failed: add the phase to `CLOSED` then, and from then
 * on its tests guard those tables.
 */
const CLOSED = new Set(['3a']);
const db = drizzle(new PGlite(), { schema });
const withFamily = familyScope(db, { role: 'app_user' });
const asFamily = familyOnlyScope(db, { role: 'app_user' });

const person = (id: string) => ({
	id,
	name: id,
	email: `${id}@test.es`,
	createdAt: new Date(),
	updatedAt: new Date()
});

/** Where a person's row is not only theirs: shared with the house, or a trip not private. */
const ONLY_THEIRS: Record<string, ReturnType<typeof sql>> = {
	note: sql`not shared`,
	planned_trip: sql`private`
};

/** How many of `who`'s rows of `table` (only theirs) a transaction sees. */
const countOf = async (tx: AnyDb, table: string, who: string) => {
	const rows = await tx.execute<{ n: number }>(
		sql`select count(*)::int as n from ${sql.identifier(table)}
			where user_id = ${who} and ${ONLY_THEIRS[table] ?? sql`true`}`
	);
	return Number((rows as unknown as { rows: { n: number }[] }).rows[0]!.n);
};

/** The «only theirs» tables, by phase of #682, each with a row of `who` (and of `familyId`). */
const PHASES: Record<string, Record<string, (who: string) => Promise<unknown>>> = {};

/** Raw rows, as the superuser: the columns as Postgres has them, whatever the app calls them. */
const insert = (statement: ReturnType<typeof sql>) => db.execute(statement);

let gameId = 0;
let episodeId = 0;
let podcastId = 0;
const walkOf: Record<string, number> = {};
const tripOf: Record<string, number> = {};

PHASES['3a'] = {
	memory: (who) =>
		insert(sql`insert into memory (family_id, user_id, text, words)
			values ('A', ${who}, ${'de ' + who}, '[]'::jsonb)`),
	rule: (who) =>
		insert(sql`insert into rule (family_id, user_id, said, understood, spec)
			values ('A', ${who}, 'cuando', 'entendido', '{}'::jsonb)`),
	heard: (who) =>
		insert(sql`insert into heard (family_id, user_id, text) values ('A', ${who}, 'dicho')`),
	chat_message: (who) =>
		insert(sql`insert into chat_message (family_id, user_id, role, text)
			values ('A', ${who}, 'user', 'hola')`),
	report: (who) =>
		insert(sql`insert into report (family_id, user_id, title, from_day, to_day)
			values ('A', ${who}, 'Informe', '2026-11-01', '2026-11-30')`),
	inbox: (who) =>
		insert(sql`insert into inbox (family_id, user_id, kind, title, body, url)
			values ('A', ${who}, 'recado', 'Recado', 'cuerpo', '/')`)
};

PHASES['3b'] = {
	note: (who) =>
		insert(sql`insert into note (family_id, user_id, source, text)
			values ('A', ${who}, 'escrita', 'nota privada')`),
	own_game_save: (who) =>
		insert(sql`insert into own_game_save (family_id, user_id, game_id)
			values ('A', ${who}, ${gameId})`)
};

PHASES['3c'] = {
	walk: async (who) => {
		const r =
			await insert(sql`insert into walk (family_id, user_id, started_at, ended_at, diagnosis)
			values ('A', ${who}, now(), now(), '{}'::jsonb) returning id`);
		walkOf[who] = (r as unknown as { rows: { id: number }[] }).rows[0]!.id;
	},
	walk_photo: (who) =>
		insert(sql`insert into walk_photo (family_id, user_id, walk_id, client_id, file, at)
			values ('A', ${who}, ${walkOf[who]}, ${'c-' + who}, 'f.jpg', now())`),
	walk_share: (who) =>
		insert(sql`insert into walk_share (family_id, user_id, walk_id, token_hash)
			values ('A', ${who}, ${walkOf[who]}, ${'hash-' + who})`),
	trip: async (who) => {
		const r = await insert(sql`insert into trip (family_id, user_id, started_at, ended_at)
			values ('A', ${who}, now(), now()) returning id`);
		tripOf[who] = (r as unknown as { rows: { id: number }[] }).rows[0]!.id;
	},
	trip_photo: (who) =>
		insert(sql`insert into trip_photo (family_id, user_id, trip_id, taken_at)
			values ('A', ${who}, ${tripOf[who]}, now())`),
	saved_place: (who) =>
		insert(sql`insert into saved_place (family_id, user_id, name, lon, lat)
			values ('A', ${who}, 'Trabajo', -1.1, 37.9)`),
	saved_route: (who) =>
		insert(sql`insert into saved_route (family_id, user_id, name, stops, line, distance, duration)
			values ('A', ${who}, 'Ruta', '[]'::jsonb, '[]'::jsonb, 1, 1)`),
	planned_trip: (who) =>
		insert(sql`insert into planned_trip (family_id, user_id, name, private)
			values ('A', ${who}, 'Escapada', true)`)
};

PHASES['3d'] = {
	watch_log: (who) =>
		insert(sql`insert into watch_log (family_id, user_id, day, minute, item, kind, title, seconds)
			values ('A', ${who}, '2026-11-30', 600, 'x', 'serie', 'Serie', 60)`),
	podcast_progress: (who) =>
		insert(sql`insert into podcast_progress (family_id, user_id, episode_id, position_sec)
			values ('A', ${who}, ${episodeId}, 30)`),
	podcast_subscription: (who) =>
		insert(sql`insert into podcast_subscription (family_id, user_id, podcast_id)
			values ('A', ${who}, ${podcastId})`)
};

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../drizzle` });
	await db.execute(sql`create role app_user nosuperuser nobypassrls`);
	await db.execute(sql`grant usage on schema public to app_user`);
	await db.execute(
		sql`grant select, insert, update, delete on all tables in schema public to app_user`
	);
	await db.execute(sql`grant usage, select on all sequences in schema public to app_user`);

	await db.insert(user).values(['ana', 'alberto', 'pepa'].map(person));
	await db.insert(family).values({ id: 'A', name: 'Casa A' });
	await db.insert(familyMember).values([
		{ userId: 'ana', familyId: 'A', role: 'admin' },
		{ userId: 'alberto', familyId: 'A' },
		{ userId: 'pepa', familyId: 'A', role: 'peque' }
	]);

	const game =
		await insert(sql`insert into own_game (family_id, system, file, key, size, title, full_name)
		values ('A', 'snes', 'j.sfc', 'k', 1, 'Juego', 'Juego') returning id`);
	gameId = (game as unknown as { rows: { id: number }[] }).rows[0]!.id;
	const pod = await insert(sql`insert into podcast (family_id, feed_url, title)
		values ('A', 'https://feed.test', 'Pod') returning id`);
	podcastId = (pod as unknown as { rows: { id: number }[] }).rows[0]!.id;
	const ep =
		await insert(sql`insert into podcast_episode (family_id, podcast_id, guid, title, audio_url)
		values ('A', ${podcastId}, 'g', 'Ep', 'https://a.test/1.mp3') returning id`);
	episodeId = (ep as unknown as { rows: { id: number }[] }).rows[0]!.id;

	for (const tables of Object.values(PHASES))
		for (const add of Object.values(tables)) {
			await add('ana');
			await add('alberto');
		}
	await PHASES['3d']!.watch_log!('pepa');
	// What is the house's, of nobody, and what Ana shares: everyone's, before and after.
	await insert(
		sql`insert into memory (family_id, text, words) values ('A', 'de la casa', '[]'::jsonb)`
	);
	await insert(sql`insert into note (family_id, user_id, source, text, shared)
		values ('A', 'ana', 'escrita', 'nota compartida', true)`);
	await insert(sql`insert into planned_trip (family_id, user_id, name, private)
		values ('A', 'ana', 'Viaje de todos', false)`);
});

for (const [phase, tables] of Object.entries(PHASES)) {
	const hole = CLOSED.has(phase) ? test : test.failing;
	describe(`phase ${phase}: only theirs, by Postgres`, () => {
		for (const table of Object.keys(tables)) {
			test(`${table}: Ana sees hers`, async () => {
				expect(await withFamily('ana', (tx) => countOf(tx, table, 'ana'))).toBeGreaterThan(0);
			});

			hole(`${table}: Alberto does not see Ana's`, async () => {
				expect(await withFamily('alberto', (tx) => countOf(tx, table, 'ana'))).toBe(0);
			});

			hole(`${table}: nor the house's key or a satellite (no person)`, async () => {
				expect(await asFamily('A', (tx) => countOf(tx, table, 'ana'))).toBe(0);
			});
		}
	});
}

describe('what stays everyone’s', () => {
	test('the house’s memory, for each person and for a satellite', async () => {
		const count = (tx: AnyDb) =>
			tx.execute(sql`select count(*)::int as n from memory where user_id is null`);
		const n = async (p: Promise<unknown>) =>
			Number(((await p) as { rows: { n: number }[] }).rows[0]!.n);
		expect(await n(withFamily('alberto', count))).toBe(1);
		expect(await n(asFamily('A', count))).toBe(1);
	});

	test('a note Ana shares with the house', async () => {
		const rows = await withFamily('alberto', (tx) =>
			tx.execute(sql`select text from note where shared`)
		);
		expect((rows as unknown as { rows: { text: string }[] }).rows.map((r) => r.text)).toEqual([
			'nota compartida'
		]);
	});

	test('a planned trip that is not private', async () => {
		const rows = await withFamily('alberto', (tx) =>
			tx.execute(sql`select name from planned_trip where user_id = 'ana' and not private`)
		);
		expect((rows as unknown as { rows: { name: string }[] }).rows.map((r) => r.name)).toEqual([
			'Viaje de todos'
		]);
	});

	test('a child’s watch log, for the adults (#682: decided 2026-12-02)', async () => {
		expect(await withFamily('alberto', (tx) => countOf(tx, 'watch_log', 'pepa'))).toBe(1);
		expect(await withFamily('ana', (tx) => countOf(tx, 'watch_log', 'pepa'))).toBe(1);
	});
});

describe('a walk shared by link', () => {
	/**
	 * What walks/share-scope.ts `live()` leaves set once the token is found: the family only (today),
	 * so the rest of that transaction could read any of its rows. Phase 3c sets the walk's owner
	 * too (`app.user_id`): then this is what it leaves, and Alberto's walks are not there.
	 */
	const asShare = <T>(fn: (tx: AnyDb) => Promise<T>) =>
		db.transaction(async (tx) => {
			await tx.execute(sql`set local role app_user`);
			await tx.execute(sql`select set_config('app.share_hash', 'hash-ana', true)`);
			await tx.execute(sql`select set_config('app.family_id', 'A', true)`);
			await tx.execute(sql`select set_config('app.user_id', 'ana', true)`);
			return fn(tx as unknown as AnyDb);
		});

	test('the shared walk itself', async () => {
		expect(await asShare((tx) => countOf(tx, 'walk', 'ana'))).toBeGreaterThan(0);
	});

	test.failing('not another person’s walks', async () => {
		expect(await asShare((tx) => countOf(tx, 'walk', 'alberto'))).toBe(0);
	});
});
