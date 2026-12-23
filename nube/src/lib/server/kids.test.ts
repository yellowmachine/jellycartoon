import { beforeAll, describe, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from './db/schema.ts';
import { family, familyMember, familyPerson, kidAccount, user } from './db/schema.ts';
import { familyOnlyScope, familyScope, wholeFamilyScope } from './family-scope.ts';
import type { Kitchen } from './fridge.ts';
import { NoFamily } from './family-scope.ts';
import { appRole } from './test-roles.ts';

/**
 * Children's accounts (#303), on a real Postgres (PGlite) as the app's role, with Better Auth's
 * own user and credential faked: given to a person without one, its adults, and taken back.
 */
const db = drizzle(new PGlite(), { schema });
// Its own: with --isolate, nothing another test mocked reaches here (storage.ts needs the env).
mock.module('#lib/server/storage.ts', () => ({
	storageReady: false,
	MAX_FILE_BYTES: 16 * 1024 * 1024,
	putFile: async () => {},
	removeFile: async () => {},
	readFile: async () => null,
	listFiles: async () => [],
	copyFile: async () => {},
	removeAllFiles: async () => {},
	fileResponse: async () => new Response()
}));
const withFamily = familyScope(db, { role: 'app_user' });
// The whole module, as kid-login.test.ts's: a mock is the process's, whichever test runs first.
mock.module('#lib/server/family.ts', () => ({
	withFamily,
	asFamily: familyOnlyScope(db, { role: 'app_user' }),
	asWholeFamily: wholeFamilyScope(db, { role: 'app_user' }),
	NoFamily
}));
mock.module('#lib/server/family-secret.ts', () => ({
	kmsOn: true,
	sealFor: async (_: string, text: string) => `cifrado:${text}`,
	openFor: async (_: string, text: string) => text,
	sealFileFor: async (_: string, bytes: Uint8Array) => bytes,
	openFileFor: async (_: string, bytes: Uint8Array) => bytes
}));
let made = 0;
mock.module('#lib/server/auth.ts', () => ({
	auth: {
		$context: Promise.resolve({
			password: { hash: async (p: string) => `hash:${p}` },
			internalAdapter: {
				createUser: async (u: { email: string; name: string }) => {
					const [row] = await db
						.insert(user)
						.values({
							id: `peque${++made}`,
							...u,
							createdAt: new Date(),
							updatedAt: new Date()
						})
						.returning();
					return row;
				},
				linkAccount: async () => {},
				deleteUser: async (id: string) => void (await db.delete(user).where(eq(user.id, id)))
			}
		}),
		// kid-login.test.ts's, unused here.
		api: {}
	}
}));

const {
	familyAdults,
	familyKids,
	giveKidAccount,
	isKidAccount,
	kidMayOpen,
	setGuardians,
	takeKidAccount
} = await import('./kids.ts');

const kitchen = (userId: string): Kitchen => ({
	familyId: 'A',
	userId,
	run: (fn) => withFamily(userId, (tx) => fn(tx))
});
const ana = kitchen('ana');

const person = (id: string) => ({
	id,
	name: id,
	email: `${id}@test.es`,
	createdAt: new Date(),
	updatedAt: new Date()
});

let lucia = 0;

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../drizzle` });
	await appRole(db);
	await db.insert(user).values(['ana', 'alberto', 'otra'].map(person));
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
	await db.insert(familyMember).values([
		{ userId: 'ana', familyId: 'A', role: 'admin' },
		{ userId: 'alberto', familyId: 'A' },
		{ userId: 'otra', familyId: 'B', role: 'admin' }
	]);
	[{ id: lucia }] = await db
		.insert(familyPerson)
		.values({ familyId: 'A', name: 'Lucía', avatar: 'zorro' })
		.returning({ id: familyPerson.id });
});

describe('a child account', () => {
	test('given to a person without one: only its family’s adults let it in', async () => {
		expect(await giveKidAccount(ana, lucia, ['ana', 'otra'])).toBe(true);
		const [kid] = await familyKids(ana);
		expect(kid).toMatchObject({ personId: lucia, guardians: ['ana'] });
		const [account] = await db.select().from(user).where(eq(user.id, kid.id));
		expect(account).toMatchObject({ name: 'Lucía' });
		expect(account.email).toEndWith('@peques.invalid');
		const [secret] = await db.select().from(kidAccount).where(eq(kidAccount.userId, kid.id));
		expect(secret.secret).toStartWith('cifrado:');
		expect(await isKidAccount(kid.id)).toBe(true);
		expect(await isKidAccount('ana')).toBe(false);
		// Not an adult who lets others in.
		expect((await familyAdults(ana)).map((a) => a.id)).toEqual(['alberto', 'ana']);
	});

	test('not twice, nor to another family’s person', async () => {
		expect(await giveKidAccount(ana, lucia, [])).toBe(false);
		expect(await giveKidAccount(kitchen('otra'), lucia, [])).toBe(false);
	});

	test('its adults, changed', async () => {
		const [kid] = await familyKids(ana);
		expect(await setGuardians(ana, kid.id, ['alberto', 'ana'])).toBe(true);
		expect((await familyKids(ana))[0].guardians.sort()).toEqual(['alberto', 'ana']);
	});

	test('taken back: a person without one again, with its name and drawing', async () => {
		const [kid] = await familyKids(ana);
		expect(await takeKidAccount(ana, kid.id)).toBe(true);
		expect(await familyKids(ana)).toEqual([]);
		const [row] = await db.select().from(familyPerson).where(eq(familyPerson.id, lucia));
		expect(row).toMatchObject({ userId: null, name: 'Lucía', avatar: 'zorro' });
	});
});

describe('where a child may go', () => {
	test('its agenda (only to look), the fridge, homework and its way out', () => {
		expect(kidMayOpen('/', 'GET')).toBe(true);
		expect(kidMayOpen('/agenda', 'GET')).toBe(true);
		// The week's weather, from the home page's days.
		expect(kidMayOpen('/tiempo', 'GET')).toBe(true);
		// AEMET's warnings in the banner (#780), not the rest of the weather's APIs.
		expect(kidMayOpen('/api/tiempo/avisos', 'GET')).toBe(true);
		expect(kidMayOpen('/api/terremotos', 'GET')).toBe(true);
		expect(kidMayOpen('/api/tiempo/sitio', 'POST')).toBe(false);
		expect(kidMayOpen('/api/noticias/leida', 'POST')).toBe(false);
		for (const path of ['/notas', '/notas/subir', '/notas/1/audio', '/paseos/fotos'])
			expect(kidMayOpen(path, 'GET')).toBe(false);
		expect(kidMayOpen('/juegos', 'GET')).toBe(false);
		expect(kidMayOpen('/estadisticas', 'GET')).toBe(false);
		// «Preguntar» (#470): adults only.
		expect(kidMayOpen('/preguntar', 'GET')).toBe(false);
		expect(kidMayOpen('/preguntar', 'POST')).toBe(false);
		// Reglas y memoria, out of Ajustes: adults only.
		expect(kidMayOpen('/reglas', 'GET')).toBe(false);
		expect(kidMayOpen('/reglas', 'POST')).toBe(false);
		expect(kidMayOpen('/api/juegos/snes/mario.7z', 'GET')).toBe(false);
		expect(kidMayOpen('/agenda', 'POST')).toBe(false);
		expect(kidMayOpen('/agenda/alarmas', 'GET')).toBe(false);
		expect(kidMayOpen('/papeles', 'GET')).toBe(false);
		expect(kidMayOpen('/papeles/1/fichero', 'GET')).toBe(false);
		expect(kidMayOpen('/nevera', 'POST')).toBe(true);
		expect(kidMayOpen('/api/nevera/notas', 'GET')).toBe(true);
		expect(kidMayOpen('/deberes/3', 'GET')).toBe(true);
		// Series and music: the house gives it only what is for children.
		expect(kidMayOpen('/series', 'GET')).toBe(true);
		expect(kidMayOpen('/watch/12', 'GET')).toBe(true);
		expect(kidMayOpen('/musica/listas', 'GET')).toBe(true);
	});
	test('Oración (#339): to listen, not to change it', () => {
		expect(kidMayOpen('/oracion', 'GET')).toBe(true);
		expect(kidMayOpen('/api/oracion/audio/3', 'GET')).toBe(true);
		expect(kidMayOpen('/oracion', 'POST')).toBe(false);
		expect(kidMayOpen('/oracion/texto/3', 'POST')).toBe(false);
	});
	test('Emergencias (#794): to look and to say where it is, not to change it', () => {
		for (const path of [
			'/emergencias',
			'/api/emergencias',
			'/carretera/donde',
			'/sin-conexion',
			'/privacidad'
		])
			expect(kidMayOpen(path, 'GET')).toBe(true);
		expect(kidMayOpen('/emergencias', 'POST')).toBe(false);
		// Its own health card (#797), to look at.
		expect(kidMayOpen('/emergencias/salud', 'GET')).toBe(true);
		expect(kidMayOpen('/emergencias/salud', 'POST')).toBe(false);
		expect(kidMayOpen('/carretera', 'GET')).toBe(false);
	});
	test('nothing else', () => {
		for (const path of [
			'/gastos',
			'/ajustes',
			'/voz',
			'/cocina',
			'/vista',
			'/vista/sonando',
			'/api/vista',
			'/viajes',
			'/paseos',
			'/paseos/guardar',
			'/api/gastos',
			'/api/music/dj'
		])
			expect(kidMayOpen(path, 'GET')).toBe(false);
		expect(kidMayOpen('/neveras', 'GET')).toBe(false);
	});
});
