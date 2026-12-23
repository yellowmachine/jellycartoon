import { beforeAll, beforeEach, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '#lib/server/db/schema.ts';
import {
	family,
	familyMember,
	familyPerson,
	healthCard,
	kidGuardian,
	medication,
	user
} from '#lib/server/db/schema.ts';
import type { HealthCard } from '#lib/health.ts';
import { familyOnlyScope, familyScope } from '#lib/server/family-scope.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { appRole } from './test-roles.ts';

/** Who sees and changes each «Ficha de salud» (#797): on PGlite as the app's role, so by Postgres. */
const db = drizzle(new PGlite(), { schema });
const withFamily = familyScope(db, { role: 'app_user' });
const asFamily = familyOnlyScope(db, { role: 'app_user' });
const kitchen = (userId: string, familyId = 'A'): Kitchen => ({
	familyId,
	userId,
	run: (fn) => withFamily(userId, (tx) => fn(tx))
});
let kmsDown = false;
mock.module('#lib/server/db/index.ts', () => ({ db }));
mock.module('#lib/server/inbox.ts', () => ({ tell: async () => {} }));
mock.module('#lib/server/family-secret.ts', () => ({
	kmsOn: true,
	sealFor: async (_: string, text: string) => `kms1.${Buffer.from(text).toString('base64')}`,
	openFor: async (_: string, value: string) =>
		kmsDown ? null : Buffer.from(value.slice(5), 'base64').toString()
}));
const { deleteHealth, healthCards, saveHealth } = await import('./health.ts');

const [ana, luis, eva, nico, berta] = [
	kitchen('ana'),
	kitchen('luis'),
	kitchen('eva'),
	kitchen('nico'),
	kitchen('berta', 'B')
];
const P = { ana: 1, luis: 2, eva: 3, nico: 4, abuelo: 5 };
const card: HealthCard = {
	allergies: 'Penicilina',
	conditions: null,
	born: null,
	weight: null,
	weightDay: null,
	contactName: null,
	contactPhone: null,
	cardNumber: null,
	blood: null
};
const yes = { shared: false, consent: true };
const seenBy = async (k: Kitchen) =>
	(await healthCards(k)).people.filter((p) => p.card).map((p) => p.name);
/** Straight to the table, past what the app offers. */
const rows = (k: Kitchen) => k.run((tx) => tx.select({ id: healthCard.personId }).from(healthCard));

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../drizzle` });
	await appRole(db);
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
	await db.insert(user).values(
		['ana', 'luis', 'eva', 'nico', 'berta'].map((id) => ({
			id,
			name: id,
			email: `${id}@test.es`,
			createdAt: new Date()
		}))
	);
	await db.insert(familyMember).values([
		{ userId: 'ana', familyId: 'A', role: 'admin' },
		{ userId: 'luis', familyId: 'A', role: 'member' },
		{ userId: 'eva', familyId: 'A', role: 'member' },
		{ userId: 'nico', familyId: 'A', role: 'peque' },
		{ userId: 'berta', familyId: 'B', role: 'admin' }
	]);
	await db.insert(familyPerson).values([
		{ id: P.ana, familyId: 'A', userId: 'ana', name: 'ana' },
		{ id: P.luis, familyId: 'A', userId: 'luis', name: 'luis' },
		{ id: P.eva, familyId: 'A', userId: 'eva', name: 'eva' },
		{ id: P.nico, familyId: 'A', userId: 'nico', name: 'nico' },
		{ id: P.abuelo, familyId: 'A', name: 'abuelo' },
		{ id: 6, familyId: 'B', userId: 'berta', name: 'berta' }
	]);
});
beforeEach(async () => {
	kmsDown = false;
	await db.delete(healthCard);
	await db.delete(kidGuardian);
	await db.insert(kidGuardian).values({ familyId: 'A', kidId: 'nico', guardianId: 'ana' });
});

test('an adult’s: theirs alone, administrator or not, until they share it', async () => {
	expect(await saveHealth(luis, P.luis, card, { shared: false, consent: false })).not.toBeNull();
	expect(await saveHealth(luis, P.luis, card, yes)).toBeNull();
	expect(await seenBy(luis)).toEqual(['luis']);
	for (const k of [ana, eva, nico, berta]) {
		expect(await seenBy(k)).toEqual([]);
		expect(await rows(k)).toEqual([]);
	}
	expect((await healthCards(ana)).others).toEqual(['luis', 'eva']);
	expect(await saveHealth(luis, P.luis, card, { shared: true, consent: false })).toBeNull();
	expect(await seenBy(ana)).toEqual(['luis']);
	// Seen, not changed nor deleted; a child, not even seen.
	expect(await saveHealth(ana, P.luis, card, yes)).not.toBeNull();
	expect(await deleteHealth(ana, P.luis)).toBe(false);
	expect(await seenBy(nico)).toEqual([]);
	expect(await seenBy(berta)).toEqual([]);
});

test('a child’s: its adults’ and its own to look; every adult’s if it has none', async () => {
	expect(await saveHealth(luis, P.nico, card, yes)).not.toBeNull();
	expect(await saveHealth(nico, P.nico, card, yes)).not.toBeNull();
	expect(await saveHealth(ana, P.nico, card, yes)).toBeNull();
	expect(await seenBy(ana)).toEqual(['nico']);
	expect(await seenBy(luis)).toEqual([]);
	const own = await healthCards(nico);
	expect(own.people).toMatchObject([{ name: 'nico', mayEdit: false, card }]);
	expect(await deleteHealth(nico, P.nico)).toBe(false);
	await db.delete(kidGuardian);
	expect(await seenBy(luis)).toEqual(['nico']);
	expect(await deleteHealth(luis, P.nico)).toBe(true);
});

test('someone without an account: every adult’s, never a child’s nor another family’s', async () => {
	expect(await saveHealth(eva, P.abuelo, card, { shared: true, consent: true })).toBeNull();
	expect(await seenBy(luis)).toEqual(['abuelo']);
	expect((await healthCards(luis)).people.at(-1)).toMatchObject({ canShare: false, shared: false });
	expect(await seenBy(nico)).toEqual([]);
	expect(await saveHealth(berta, P.abuelo, card, yes)).not.toBeNull();
	expect(await rows(berta)).toEqual([]);
});

test('Postgres itself refuses, and gives nothing to the house or a satellite', async () => {
	await saveHealth(luis, P.luis, card, { shared: true, consent: true });
	expect(await asFamily('A', (tx) => tx.select().from(healthCard))).toEqual([]);
	const add = (k: Kitchen, personId: number) =>
		k.run((tx) => tx.insert(healthCard).values({ familyId: 'A', personId, card: 'x' }));
	expect(add(ana, P.eva)).rejects.toThrow();
	expect(add(nico, P.nico)).rejects.toThrow();
	await ana.run((tx) => tx.update(healthCard).set({ card: 'x' }));
	expect((await db.select().from(healthCard))[0]!.card).toStartWith('kms1.');
});

test('sealed whole; not opened now, neither shown nor written over; deleted, gone', async () => {
	await saveHealth(ana, P.ana, card, yes);
	const [kept] = await db.select().from(healthCard);
	expect(kept!.card).not.toContain('Penicilina');
	expect(kept!.consentBy).toBe('ana');
	kmsDown = true;
	expect((await healthCards(ana)).people[0]!.card).toBe('unread');
	expect(await saveHealth(ana, P.ana, { ...card, allergies: 'x' }, yes)).not.toBeNull();
	kmsDown = false;
	expect((await healthCards(ana)).people[0]!.card).toEqual(card);
	expect(await deleteHealth(ana, P.ana)).toBe(true);
	expect(await db.select().from(healthCard)).toEqual([]);
});

test('its medication, from Medicación: only what is taken now', async () => {
	const m = { familyId: 'A', personId: P.ana, times: ['09:00', '21:00'], startDay: '2020-01-01' };
	await db.insert(medication).values([
		{ ...m, name: 'Hierro', dose: '1 pastilla' },
		{ ...m, name: 'Antibiótico', endDay: '2020-01-08' }
	]);
	await saveHealth(ana, P.ana, card, yes);
	const { medication: taken } = (await healthCards(ana)).people[0]!;
	expect(taken).toHaveLength(1);
	expect(taken[0]).toContain('Hierro');
	expect(taken[0]).toContain('09:00, 21:00');
});
