import { beforeAll, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql } from 'drizzle-orm';
import { localDay } from 'comun/agenda.ts';
import * as schema from '#lib/server/db/schema.ts';
import { expense, expenseLine, family, income, productMeasure } from '#lib/server/db/schema.ts';
import type { Kitchen } from '#lib/server/fridge.ts';

/** Gastos → Búsqueda on a real Postgres (PGlite, in memory), with the migrations as they are. */
const db = drizzle(new PGlite(), { schema });
/** As the app's role (`nube_app` in production), to whom row-level security applies. */
const k: Kitchen = {
	familyId: 'A',
	userId: null,
	run: (fn) =>
		db.transaction(async (tx) => {
			await tx.execute(sql`set local role app_user`);
			await tx.execute(sql`select set_config('app.family_id', 'A', true)`);
			return fn(tx);
		})
};
// Bun's module mocks are the whole run's: the same as ai-costs.test.ts's.
mock.module('#lib/server/fridge.ts', () => ({
	// calories.ts's (#562), unused here.
	dayOf: (d: Date) => d.toISOString().slice(0, 10),
	houseKitchen: () => k,
	wholeFamilyKitchen: () => k,
	today: localDay, // chat.test.ts's, unused here: a mock's names are fixed by the first one.
	toBuy: async () => [],
	addItems: async () => []
}));
mock.module('#lib/server/storage.ts', () => ({
	storageReady: true,
	putFile: async () => {},
	removeFile: async () => {},
	readFile: async () => null,
	listFiles: async () => [],
	fileResponse: async () => new Response()
}));
mock.module('#lib/server/openrouter.ts', () => ({
	completeJson: async () => ({}),
	VISION_MODEL: '',
	// chat.test.ts's, unused here.
	chatWithTools: async () => {
		throw new Error('Sin IA en esta prueba');
	},
	sayableError: (message: string) => message
}));
mock.module('#lib/server/family-settings.ts', () => ({ openRouterKey: async () => null }));
const { searchExpenses } = await import('./expenses.ts');
const { moneyDocuments } = await import('./documents.ts');
const { correctMeasure, keepRead, measuresOf, measureMissing, measureProblem, isMeasuring } =
	await import('./measures.ts');

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../../drizzle` });
	await db.execute(sql`create role app_user nosuperuser nobypassrls`);
	await db.execute(sql`grant usage on schema public to app_user`);
	await db.execute(
		sql`grant select, insert, update, delete on all tables in schema public to app_user`
	);
	await db.execute(sql`grant usage on all sequences in schema public to app_user`);
	await db.insert(family).values({ id: 'A', name: 'Casa A' });
	const [mercadona] = await db
		.insert(expense)
		.values({
			familyId: 'A',
			date: '2026-10-20',
			store: 'Mercadona',
			category: 'Comida',
			total: 1250,
			source: 'mano'
		})
		.returning();
	await db.insert(expense).values({
		familyId: 'A',
		date: '2026-10-25',
		store: 'Café Central',
		category: 'Comida',
		total: 300,
		source: 'mano'
	});
	await db
		.insert(expenseLine)
		.values({ familyId: 'A', expenseId: mercadona.id, position: 0, text: 'Plátanos', amount: 250 });
});

test('by the shop, accents aside', async () =>
	expect(
		(await searchExpenses(k, { text: 'cafe', from: null, to: null })).map((e) => e.store)
	).toEqual(['Café Central']));

test('by a line', async () =>
	expect(
		(await searchExpenses(k, { text: 'platano', from: null, to: null })).map((e) => e.store)
	).toEqual(['Mercadona']));

test('between two days', async () =>
	expect(
		(await searchExpenses(k, { text: '', from: '2026-10-21', to: '2026-10-31' })).map(
			(e) => e.store
		)
	).toEqual(['Café Central']));

test('only among some (#459), and with no words nor days, all of those', async () => {
	const all = await searchExpenses(k, { text: '', from: null, to: null }, { limit: null });
	const mercadona = all.find((e) => e.store === 'Mercadona')!;
	expect(
		(await searchExpenses(k, { text: '', from: null, to: null }, { ids: [mercadona.id] })).map(
			(e) => e.store
		)
	).toEqual(['Mercadona']);
	expect(await searchExpenses(k, { text: '', from: null, to: null }, { ids: [] })).toEqual([]);
});

test('what Papeles finds (#401): only with its file, by line or concept, the newest first', async () => {
	const [media] = await db
		.insert(expense)
		.values({
			familyId: 'A',
			date: '2026-09-01',
			store: 'MediaMarkt',
			category: 'Casa',
			total: 49900,
			source: 'mano',
			receipt: 'media.pdf'
		})
		.returning();
	await db.insert(expenseLine).values({
		familyId: 'A',
		expenseId: media.id,
		position: 0,
		text: 'Lavadora Bosch',
		amount: 49900
	});
	// The same words, without a file: not a paper.
	await db.insert(expense).values({
		familyId: 'A',
		date: '2026-09-02',
		store: 'Lavadora a mano',
		category: 'Casa',
		total: 100,
		source: 'mano'
	});
	const [sale] = await db
		.insert(income)
		.values({
			familyId: 'A',
			date: '2026-10-01',
			concept: 'Venta de lavadora vieja',
			category: 'Otros',
			amount: 5000,
			document: 'venta.pdf'
		})
		.returning();
	await db.insert(income).values({
		familyId: 'A',
		date: '2026-10-02',
		concept: 'Lavadora sin factura',
		category: 'Otros',
		amount: 100
	});
	const found = await moneyDocuments(k, 'LAVADORA');
	expect(found.map((d) => [d.kind, d.id])).toEqual([
		['ingreso', sale.id],
		['gasto', media.id]
	]);
	expect(found[1]).toMatchObject({
		title: 'MediaMarkt',
		line: 'Lavadora Bosch',
		file: `/gastos/ticket/${media.id}`,
		place: `/gastos?mes=2026-09&gasto=${media.id}`
	});
	expect(found[0]!.line).toBeNull();
	expect(await moneyDocuments(k, 'nada de esto')).toEqual([]);
});

test('by category, with the days', async () => {
	expect(
		(
			await searchExpenses(
				k,
				{ text: '', from: '2026-10-01', to: '2026-10-31' },
				{ category: 'Comida' }
			)
		).map((e) => e.store)
	).toEqual(['Café Central', 'Mercadona']);
	expect(
		await searchExpenses(
			k,
			{ text: '', from: '2026-10-01', to: '2026-10-31' },
			{ category: 'Gasolina' }
		)
	).toEqual([]);
});

test('by the total, both ends included', async () => {
	const stores = async (min: number | null, max: number | null) =>
		(await searchExpenses(k, { text: '', from: '2026-10-01', to: '2026-10-31' }, { min, max })).map(
			(e) => e.store
		);
	expect(await stores(300, 1250)).toEqual(['Café Central', 'Mercadona']);
	expect(await stores(301, null)).toEqual(['Mercadona']);
	expect(await stores(null, 1249)).toEqual(['Café Central']);
	expect(await stores(1251, null)).toEqual([]);
});

test('by a line’s amount: some line in the range, and the words in that same line', async () => {
	const stores = async (text: string, min: number | null, max: number | null) =>
		(
			await searchExpenses(
				k,
				{ text, from: '2026-10-01', to: '2026-10-31' },
				{ min, max, byLine: true }
			)
		).map((e) => e.store);
	// Mercadona's 12,50 € has Plátanos at 2,50 €; Café Central has no lines.
	expect(await stores('', 200, 300)).toEqual(['Mercadona']);
	expect(await stores('', 300, null)).toEqual([]);
	expect(await stores('platano', null, 250)).toEqual(['Mercadona']);
	expect(await stores('platano', null, 249)).toEqual([]);
	expect(await stores('mercadona', 250, 250)).toEqual(['Mercadona']);
	expect(await stores('leche', 200, 300)).toEqual([]);
});

test('a product’s measure by hand, by its text as lineKey leaves it', async () => {
	expect(
		await correctMeasure(k, 'Cerveza  PACK 6x33', {
			byWeight: false,
			units: 6,
			size: 330,
			unit: 'ml',
			kind: ' Cerveza '
		})
	).toBe(true);
	expect(
		await correctMeasure(k, '   ', { byWeight: false, units: 1, size: 1, unit: 'ml', kind: null })
	).toBe(false);
	// Written again: the same row; by weight, neither units nor size.
	await correctMeasure(k, 'Platanos', {
		byWeight: true,
		units: 3,
		size: 900,
		unit: 'g',
		kind: ''
	});
	const found = await measuresOf(k, ['cerveza pack 6x33', 'platanos', 'nada']);
	expect(found.get('cerveza pack 6x33')).toEqual({
		byWeight: false,
		units: 6,
		size: 330,
		unit: 'ml',
		kind: 'cerveza',
		byHand: true
	});
	expect(found.get('platanos')).toEqual({
		byWeight: true,
		units: 1,
		size: null,
		unit: null,
		kind: null,
		byHand: true
	});
	expect(found.has('nada')).toBe(false);
});

test('without an OpenRouter key, the measures are not read and the page is told why', async () => {
	await measureMissing('A', [{ key: 'leche', text: 'LECHE', examples: [] }]);
	expect(isMeasuring('A')).toBe(false);
	expect(measureProblem('A')).toContain('clave de OpenRouter');
	expect((await measuresOf(k, ['leche'])).size).toBe(0);
	// Not tried again at once: the page shows why instead of «leyendo» for ever.
	void measureMissing('A', [{ key: 'leche', text: 'LECHE', examples: [] }]);
	expect(isMeasuring('A')).toBe(false);
});

test('measured before kinds: read again, but what was written by hand stays', async () => {
	// Two without a kind (as before #672): one read by the AI, one written by hand; one with its kind.
	await db.insert(productMeasure).values([
		{ familyId: 'A', text: 'agua 1,5l', units: 1, size: 500, unit: 'ml' },
		{ familyId: 'A', text: 'arroz sos', units: 1, size: 900, unit: 'g', byHand: true },
		{ familyId: 'A', text: 'pan', units: 1, size: 400, unit: 'g', kind: 'pan' }
	]);
	const ask = (key: string) => ({ key, text: key.toUpperCase(), examples: [] });
	const read = (size: number, unit: 'ml' | 'g', kind: string) => ({
		byWeight: false,
		units: 1,
		size,
		unit,
		kind
	});
	await keepRead(
		k,
		[ask('agua 1,5l'), ask('arroz sos'), ask('pan'), ask('nuevo')],
		new Map([
			['agua 1,5l', read(1500, 'ml', 'agua')],
			['arroz sos', read(1000, 'g', 'arroz')],
			['pan', read(250, 'g', 'barra de pan')]
		])
	);
	const found = await measuresOf(k, ['agua 1,5l', 'arroz sos', 'pan', 'nuevo']);
	// By the AI: all of it again.
	expect(found.get('agua 1,5l')).toMatchObject({ size: 1500, kind: 'agua', byHand: false });
	// By hand: its 900 g stay; only the kind is added.
	expect(found.get('arroz sos')).toMatchObject({ size: 900, kind: 'arroz', byHand: true });
	// With its kind: untouched.
	expect(found.get('pan')).toMatchObject({ size: 400, kind: 'pan' });
	// Skipped by the AI: no measure, and the product itself as its kind.
	expect(found.get('nuevo')).toMatchObject({ size: null, kind: 'nuevo' });
});
