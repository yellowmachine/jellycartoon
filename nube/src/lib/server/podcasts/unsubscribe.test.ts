import { beforeAll, describe, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { family, familyMember, podcast, podcastSubscription, user } from '../db/schema.ts';
import { testKitchens } from '../test-kitchens.ts';

/**
 * Leaving a podcast (#682): each one's subscriptions are only theirs, so whether anyone else
 * still follows it is looked at among everyone's. Real Postgres (PGlite), the app's role.
 */
const db = drizzle(new PGlite(), { schema });
const { kitchen, wholeFamily } = testKitchens(db);
mock.module('#lib/server/fridge.ts', () => ({
	wholeFamilyKitchen: (familyId: string) => wholeFamily(familyId)
}));
const { unsubscribe } = await import('./podcasts.ts');

const person = (id: string) => ({
	id,
	name: id,
	email: `${id}@test.es`,
	createdAt: new Date(),
	updatedAt: new Date()
});

let podcastId = 0;

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../../drizzle` });
	await db.execute(sql`create role app_user nosuperuser nobypassrls`);
	await db.execute(sql`grant usage on schema public to app_user`);
	await db.execute(
		sql`grant select, insert, update, delete on all tables in schema public to app_user`
	);
	await db.execute(sql`grant usage, select on all sequences in schema public to app_user`);
	await db.insert(user).values(['ana', 'alberto'].map(person));
	await db.insert(family).values({ id: 'A', name: 'Casa A' });
	await db.insert(familyMember).values([
		{ userId: 'ana', familyId: 'A', role: 'admin' },
		{ userId: 'alberto', familyId: 'A' }
	]);
	const [p] = await db
		.insert(podcast)
		.values({ familyId: 'A', feedUrl: 'https://feed.test', title: 'Pod' })
		.returning({ id: podcast.id });
	podcastId = p!.id;
	await db.insert(podcastSubscription).values([
		{ familyId: 'A', userId: 'ana', podcastId },
		{ familyId: 'A', userId: 'alberto', podcastId }
	]);
});

describe('unsubscribe', () => {
	test('one leaving it keeps it for who still follows it; the last one, gone', async () => {
		await unsubscribe(kitchen('A', 'ana'), podcastId);
		const left = await db.select().from(podcastSubscription);
		expect(left.map((s) => s.userId)).toEqual(['alberto']);
		expect(await db.select().from(podcast)).toHaveLength(1);

		await unsubscribe(kitchen('A', 'alberto'), podcastId);
		expect(await db.select().from(podcast)).toEqual([]);
	});
});
