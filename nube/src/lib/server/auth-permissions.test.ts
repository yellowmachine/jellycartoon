import { beforeAll, describe, expect, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql, type SQL } from 'drizzle-orm';
import * as schema from './db/schema.ts';
import { appRole } from './test-roles.ts';

/**
 * Better Auth's tables (#682, phase 6) on a real Postgres (PGlite), with the migrations and the
 * permissions as production has them (scripts/permisos.sql): the app's role sees of a person only
 * what it shows, never a session, a password, a token or a second step's secret; Better Auth's sees
 * all of its own and nothing of the families'.
 */
const db = drizzle(new PGlite(), { schema });

/** One query as a role (who asks, `settings`), its rows, or the error Postgres gave. */
async function as(role: string, query: SQL, settings: Record<string, string> = {}) {
	try {
		return await db.transaction(async (tx) => {
			await tx.execute(sql.raw(`set local role ${role}`));
			for (const [name, value] of Object.entries(settings))
				await tx.execute(sql`select set_config(${name}, ${value}, true)`);
			return (await tx.execute(query)).rows;
		});
	} catch (error) {
		const cause = (error as { cause?: { message?: string } }).cause;
		return `error: ${cause?.message ?? String(error)}`;
	}
}

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../drizzle` });
	await appRole(db);
	await db.execute(sql`
		insert into auth."user" (id, name, email, created_at, updated_at)
		values ('ana', 'Ana', 'ana@test.es', now(), now()), ('peque', 'Lucía', 'lucia@test.es', now(), now())`);
	await db.execute(sql`
		insert into auth.session (id, token, user_id, expires_at, created_at, updated_at)
		values ('s1', 'secreto', 'ana', now() + interval '1 day', now(), now())`);
	await db.execute(sql`
		insert into auth.account (id, account_id, provider_id, user_id, password, created_at, updated_at)
		values ('a1', 'ana', 'credential', 'ana', 'hash', now(), now())`);
	await db.execute(sql`insert into family (id, name) values ('A', 'Casa A')`);
	await db.execute(sql`
		insert into family_member (user_id, family_id, role)
		values ('ana', 'A', 'admin'), ('peque', 'A', 'peque')`);
});

/** Who asks, as `withFamily` says it (#682, 6b): without it, the app sees no account. */
const family = { 'app.user_id': 'ana', 'app.family_id': 'A' };

describe("the app's role", () => {
	test('reads what it shows of a person', async () => {
		expect(
			await as(
				'app_user',
				sql`select id, name, email, email_verified, created_at, two_factor_enabled from auth."user" order by id`,
				family
			)
		).toMatchObject([{ id: 'ana', name: 'Ana', email: 'ana@test.es' }, { id: 'peque' }]);
		expect(await as('app_user', sql`select count(*)::int as n from auth."user"`, family)).toEqual([
			{ n: 2 }
		]);
	});

	test('changes their name and whether their email is checked, nothing else', async () => {
		expect(
			await as(
				'app_user',
				sql`update auth."user" set name = 'Ana M.', email_verified = true, updated_at = now() where id = 'ana' returning id`,
				family
			)
		).toEqual([{ id: 'ana' }]);
		expect(await as('app_user', sql`update auth."user" set email = 'otra@test.es'`)).toStartWith(
			'error: permission denied'
		);
		expect(await as('app_user', sql`delete from auth."user" where id = 'peque'`)).toStartWith(
			'error: permission denied'
		);
		expect(
			await as(
				'app_user',
				sql`insert into auth."user" (id, name, email, created_at, updated_at) values ('x', 'X', 'x@test.es', now(), now())`
			)
		).toStartWith('error: permission denied');
	});

	test('never a whole row, a session, a password, a token or a secret', async () => {
		for (const query of [
			sql`select * from auth."user"`,
			sql`select image from auth."user"`,
			sql`select token from auth.session`,
			sql`select count(*) from auth.session`,
			sql`select password from auth.account`,
			sql`select * from auth.verification`,
			sql`select * from auth.two_factor`,
			sql`select * from auth.jwks`,
			sql`select * from auth.oauth_access_token`,
			sql`select * from auth.oauth_client`,
			sql`update auth.session set expires_at = now()`,
			sql`delete from auth.account`
		])
			expect(await as('app_user', query)).toStartWith('error: permission denied');
	});
});

describe("Better Auth's role", () => {
	test('has all of its own tables', async () => {
		expect(await as('nube_auth', sql`select token from auth.session`)).toEqual([
			{ token: 'secreto' }
		]);
		expect(await as('nube_auth', sql`select password from auth.account`)).toEqual([
			{ password: 'hash' }
		]);
		expect(await as('nube_auth', sql`update auth.session set expires_at = now()`)).toEqual([]);
	});

	test("nothing of the families'", async () => {
		expect(await as('nube_auth', sql`select * from family`)).toStartWith(
			'error: permission denied'
		);
		expect(await as('nube_auth', sql`select * from family_member`)).toStartWith(
			'error: permission denied'
		);
		// Only who is in one, for the policies of `user`: and not a row of it.
		expect(await as('nube_auth', sql`select user_id from family_member`)).toEqual([]);
	});

	test('deleting an account takes its rows in the family with it', async () => {
		expect(await as('nube_auth', sql`delete from auth."user" where id = 'peque'`)).toEqual([]);
		const left = await db.execute(sql`select user_id from family_member`);
		expect(left.rows).toEqual([{ user_id: 'ana' }]);
	});
});
