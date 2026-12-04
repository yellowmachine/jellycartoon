import { beforeAll, describe, expect, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq, sql } from 'drizzle-orm';
import * as schema from './db/schema.ts';
import { family, familyMember, user } from './db/schema.ts';
import { familyOnlyScope, familyScope, userScope, type AnyDb } from './family-scope.ts';
import { appRole } from './test-roles.ts';

/**
 * Who the app sees of the accounts (#682, 6b) on a real Postgres (PGlite), with the migrations and
 * the permissions as production has them: the person asking, their family (the family's house and
 * its satellites too), and everyone only for the service's administrator and Better Auth's role.
 * Never someone of another family, nor anyone without saying who asks.
 */
const db = drizzle(new PGlite(), { schema });
const withFamily = familyScope(db, { role: 'app_user' });
const asFamily = familyOnlyScope(db, { role: 'app_user' });
const asUser = userScope(db, { role: 'app_user' });

/** As a role, with these settings, in one transaction. */
const as = <T>(role: string, settings: Record<string, string>, fn: (tx: AnyDb) => Promise<T>) =>
	db.transaction(async (tx) => {
		await tx.execute(sql`select set_config('role', ${role}, true)`);
		for (const [name, value] of Object.entries(settings))
			await tx.execute(sql`select set_config(${name}, ${value}, true)`);
		return fn(tx as unknown as AnyDb);
	});

const ids = async (tx: AnyDb) =>
	(await tx.select({ id: user.id }).from(user).orderBy(user.id)).map((r) => r.id);

const person = (id: string) => ({
	id,
	name: id,
	email: `${id}@test.es`,
	createdAt: new Date(),
	updatedAt: new Date()
});

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../drizzle` });
	await appRole(db);
	await db.insert(user).values(['ana', 'alberto', 'lucia', 'berta', 'nadie'].map(person));
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
	await db.insert(familyMember).values([
		{ userId: 'ana', familyId: 'A', role: 'admin' },
		{ userId: 'alberto', familyId: 'A', role: 'member' },
		{ userId: 'lucia', familyId: 'A', role: 'peque' },
		{ userId: 'berta', familyId: 'B', role: 'admin' }
	]);
});

describe('who the app sees', () => {
	test('a person, their family, children too: never another family', async () => {
		expect(await withFamily('ana', ids)).toEqual(['alberto', 'ana', 'lucia']);
		expect(await withFamily('berta', ids)).toEqual(['berta']);
	});

	test("a family's house or satellite: its people, without a person", async () => {
		expect(await asFamily('A', ids)).toEqual(['alberto', 'ana', 'lucia']);
		expect(await asFamily('B', ids)).toEqual(['berta']);
	});

	test('someone of no family: only themselves', async () => {
		expect(await asUser('nadie', ids)).toEqual(['nadie']);
	});

	test('without saying who asks: no one', async () => {
		expect(await as('app_user', {}, ids)).toEqual([]);
	});

	test("the service's administrator, for /admin: everyone", async () => {
		expect(await as('app_user', { 'app.is_admin': 'true' }, ids)).toEqual([
			'alberto',
			'ana',
			'berta',
			'lucia',
			'nadie'
		]);
	});

	test("Better Auth's role: everyone, without saying anything", async () => {
		expect(await as('nube_auth', {}, ids)).toEqual(['alberto', 'ana', 'berta', 'lucia', 'nadie']);
	});
});

describe('who the app changes', () => {
	test("a name in their family (Agenda's people), not in another", async () => {
		const changed = await withFamily('ana', async (tx) => [
			...(await tx
				.update(user)
				.set({ name: 'Alberto M.' })
				.where(eq(user.id, 'alberto'))
				.returning({ id: user.id })),
			...(await tx
				.update(user)
				.set({ name: 'Berta X.' })
				.where(eq(user.id, 'berta'))
				.returning({ id: user.id }))
		]);
		expect(changed).toEqual([{ id: 'alberto' }]);
		const [berta] = await db.select({ name: user.name }).from(user).where(eq(user.id, 'berta'));
		expect(berta!.name).toBe('berta');
	});

	test('their own, with no family yet (an invitation accepted)', async () => {
		const changed = await asUser('nadie', (tx) =>
			tx
				.update(user)
				.set({ emailVerified: true })
				.where(eq(user.id, 'nadie'))
				.returning({ id: user.id })
		);
		expect(changed).toEqual([{ id: 'nadie' }]);
	});
});
