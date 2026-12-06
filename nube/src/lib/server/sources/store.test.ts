import { beforeAll, expect, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '#lib/server/db/schema.ts';
import { family, familyMember, user } from '#lib/server/db/schema.ts';
import { PROTONDB } from '#lib/pizca-sources.ts';
import { testKitchens } from '../test-kitchens.ts';
import { appRole } from '../test-roles.ts';
import { addSource, deleteSource, listSources } from './store.ts';

/** «Reglas → Fuentes» (#711) on a real Postgres (PGlite) as the app's role: each family's own. */
const db = drizzle(new PGlite(), { schema });
const { kitchen } = testKitchens(db);
const person = (id: string) => ({
	id,
	name: id,
	email: `${id}@test.es`,
	createdAt: new Date(),
	updatedAt: new Date()
});

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../../drizzle` });
	await appRole(db);
	await db.insert(user).values(['ana', 'pedro', 'eva'].map(person));
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
	await db.insert(familyMember).values([
		{ userId: 'ana', familyId: 'A', role: 'admin' },
		{ userId: 'pedro', familyId: 'A', role: 'member' },
		{ userId: 'eva', familyId: 'B', role: 'admin' }
	]);
});

test('any adult adds a source, once, only well made; the family sees it, another does not', async () => {
	const pedro = kitchen('A', 'pedro');
	expect(await addSource(pedro, 'pedro', PROTONDB)).toBeNull();
	expect(await addSource(kitchen('A', 'ana'), 'ana', PROTONDB)).toContain('Ya hay');
	expect(
		await addSource(pedro, 'pedro', { ...PROTONDB, name: 'otra', url: 'http://x.es/{app}' })
	).toContain('https');
	const mine = await listSources(kitchen('A', 'ana'));
	expect(mine.map((x) => x.def.name)).toEqual(['proton']);
	expect(await listSources(kitchen('B', 'eva'))).toEqual([]);
	// Another family's id: nothing happens to it.
	await deleteSource(kitchen('B', 'eva'), mine[0]!.id);
	expect(await listSources(pedro)).toHaveLength(1);
	await deleteSource(pedro, mine[0]!.id);
	expect(await listSources(pedro)).toEqual([]);
});
