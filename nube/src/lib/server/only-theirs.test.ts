import { beforeAll, describe, expect, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql, type SQL } from 'drizzle-orm';
import { PgDialect, type PgPolicy } from 'drizzle-orm/pg-core';
import * as schema from './db/schema.ts';
import { family, familyMember, onlyTheirs, user } from './db/schema.ts';
import { familyOnlyScope, familyScope, wholeFamilyScope, type AnyDb } from './family-scope.ts';

/**
 * The pieces of #682 (phase 1), before any table has them: `onlyTheirs`'s policies, as Postgres
 * runs them, on tables made here only, and `asWholeFamily`. Real Postgres (PGlite), the app's role.
 */
const db = drizzle(new PGlite(), { schema });
const withFamily = familyScope(db, { role: 'app_user' });
const asFamily = familyOnlyScope(db, { role: 'app_user' });
const asWholeFamily = wholeFamilyScope(db, { role: 'app_user' });

const person = (id: string) => ({
	id,
	name: id,
	email: `${id}@test.es`,
	createdAt: new Date(),
	updatedAt: new Date()
});

const dialect = new PgDialect();
/** A policy's condition as SQL text: none of these carry parameters. */
const text = (condition: SQL) => {
	const { sql: s, params } = dialect.sqlToQuery(condition);
	if (params.length) throw new Error('Una política con parámetros');
	return s;
};

/** A table of the family's, as family.schema.ts makes them, with `onlyTheirs`'s on top. */
async function makeTable(name: string, policies: PgPolicy[], extra = '') {
	await db.execute(
		sql.raw(`create table ${name} (id serial primary key, family_id text not null,
			user_id text, shared boolean not null default false ${extra})`)
	);
	await db.execute(sql.raw(`alter table ${name} enable row level security`));
	await db.execute(sql.raw(`grant select, insert, update, delete on ${name} to app_user`));
	await db.execute(sql.raw(`grant usage, select on sequence ${name}_id_seq to app_user`));
	await db.execute(
		sql.raw(`create policy ${name}_own on ${name} for all
			using (family_id = nullif(current_setting('app.family_id', true), ''))
			with check (family_id = nullif(current_setting('app.family_id', true), ''))`)
	);
	for (const p of policies)
		await db.execute(
			sql.raw(
				`create policy ${p.name} on ${name} as ${p.as} for ${p.for}` +
					(p.using ? ` using (${text(p.using)})` : '') +
					(p.withCheck ? ` with check (${text(p.withCheck)})` : '')
			)
		);
	await db.execute(
		sql.raw(`insert into ${name} (family_id, user_id, shared) values
			('A', 'ana', false), ('A', 'ana', true), ('A', 'alberto', false), ('A', null, false),
			('B', 'berta', false)`)
	);
}

const who = (tx: AnyDb, table: string) =>
	tx
		.execute(sql.raw(`select coalesce(user_id, 'casa') as who, shared from ${table} order by id`))
		.then((r) =>
			(r as unknown as { rows: { who: string; shared: boolean }[] }).rows.map(
				(x) => x.who + (x.shared ? '+' : '')
			)
		);

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../drizzle` });
	await db.execute(sql`create role app_user nosuperuser nobypassrls`);
	await db.execute(sql`grant usage on schema public to app_user`);
	await db.execute(
		sql`grant select, insert, update, delete on all tables in schema public to app_user`
	);
	await db.execute(sql`grant usage, select on all sequences in schema public to app_user`);
	await db.insert(user).values(['ana', 'alberto', 'berta'].map(person));
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
	await db.insert(familyMember).values([
		{ userId: 'ana', familyId: 'A', role: 'admin' },
		{ userId: 'alberto', familyId: 'A' },
		{ userId: 'berta', familyId: 'B', role: 'admin' }
	]);
	const userId = sql.raw('user_id');
	await makeTable('t_private', onlyTheirs('t_private_theirs', userId));
	await makeTable(
		't_shared',
		onlyTheirs('t_shared_theirs', userId, { alsoSeen: sql.raw('shared') })
	);
	await makeTable('t_inbox', onlyTheirs('t_inbox_theirs', userId, { othersMayAdd: true }));
	// `shared` here as «not private»: a planned trip, private or not.
	await makeTable(
		't_trip',
		onlyTheirs('t_trip_theirs', userId, { privateWhen: sql.raw('not shared') })
	);
});

describe('onlyTheirs', () => {
	test('each person sees theirs and the house’s, of their family only', async () => {
		expect(await withFamily('ana', (tx) => who(tx, 't_private'))).toEqual(['ana', 'ana+', 'casa']);
		expect(await withFamily('alberto', (tx) => who(tx, 't_private'))).toEqual(['alberto', 'casa']);
	});

	test('a house’s or a satellite’s key: the house’s only', async () => {
		expect(await asFamily('A', (tx) => who(tx, 't_private'))).toEqual(['casa']);
	});

	test('the clock’s jobs: everyone’s, still of that family only', async () => {
		expect(await asWholeFamily('A', (tx) => who(tx, 't_private'))).toEqual([
			'ana',
			'ana+',
			'alberto',
			'casa'
		]);
	});

	test('nor can one change, delete or write as another', async () => {
		await withFamily('alberto', (tx) =>
			tx.execute(sql`update t_private set shared = true where user_id = 'ana'`)
		);
		await withFamily('alberto', (tx) =>
			tx.execute(sql`delete from t_private where user_id = 'ana'`)
		);
		expect(await withFamily('ana', (tx) => who(tx, 't_private'))).toEqual(['ana', 'ana+', 'casa']);
		await expect(
			withFamily('alberto', (tx) =>
				tx.execute(sql`insert into t_private (family_id, user_id) values ('A', 'ana')`)
			)
		).rejects.toThrow();
		// Nor hand theirs over to another.
		await expect(
			withFamily('alberto', (tx) =>
				tx.execute(sql`update t_private set user_id = 'ana' where user_id = 'alberto'`)
			)
		).rejects.toThrow();
	});

	test('alsoSeen: what Ana shares, for the whole family', async () => {
		expect(await withFamily('alberto', (tx) => who(tx, 't_shared'))).toEqual([
			'ana+',
			'alberto',
			'casa'
		]);
		// Seen, neither changed nor deleted.
		await withFamily('alberto', (tx) =>
			tx.execute(sql`update t_shared set shared = false where user_id = 'ana'`)
		);
		await withFamily('alberto', (tx) =>
			tx.execute(sql`delete from t_shared where user_id = 'ana'`)
		);
		expect(await withFamily('ana', (tx) => who(tx, 't_shared'))).toEqual(['ana', 'ana+', 'casa']);
	});

	test('othersMayAdd: a message left for Ana, which Alberto then does not see', async () => {
		await withFamily('alberto', (tx) =>
			tx.execute(sql`insert into t_inbox (family_id, user_id) values ('A', 'ana')`)
		);
		expect(await withFamily('alberto', (tx) => who(tx, 't_inbox'))).toEqual(['alberto', 'casa']);
		expect(await withFamily('ana', (tx) => who(tx, 't_inbox'))).toEqual([
			'ana',
			'ana+',
			'casa',
			'ana'
		]);
		// Nor for another family.
		await expect(
			withFamily('alberto', (tx) =>
				tx.execute(sql`insert into t_inbox (family_id, user_id) values ('B', 'berta')`)
			)
		).rejects.toThrow();
	});
	test('privateWhen: what is not private, the whole family’s for all; the private, theirs', async () => {
		expect(await withFamily('alberto', (tx) => who(tx, 't_trip'))).toEqual([
			'ana+',
			'alberto',
			'casa'
		]);
		// Nor made private, being another's.
		await expect(
			withFamily('alberto', (tx) =>
				tx.execute(sql`update t_trip set shared = false where user_id = 'ana'`)
			)
		).rejects.toThrow();
		// What is the family's, changed and deleted by anyone of it; the private, by no one else.
		await withFamily('alberto', (tx) => tx.execute(sql`delete from t_trip where user_id = 'ana'`));
		expect(await withFamily('ana', (tx) => who(tx, 't_trip'))).toEqual(['ana', 'casa']);
	});
});

describe('asWholeFamily', () => {
	test('says the family and the whole family; no person', async () => {
		const settings = await asWholeFamily('A', (tx) =>
			tx.execute(sql`select current_setting('app.family_id', true) as family,
				current_setting('app.whole_family', true) as whole,
				coalesce(current_setting('app.user_id', true), '') as person`)
		);
		expect((settings as unknown as { rows: unknown[] }).rows[0]).toEqual({
			family: 'A',
			whole: 'true',
			person: ''
		});
	});

	test('only for its transaction: the next one starts with nothing', async () => {
		await asWholeFamily('A', async () => {});
		const after = await withFamily('ana', (tx) =>
			tx.execute(sql`select coalesce(current_setting('app.whole_family', true), '') as whole`)
		);
		expect((after as unknown as { rows: { whole: string }[] }).rows[0]!.whole).toBe('');
	});
});
