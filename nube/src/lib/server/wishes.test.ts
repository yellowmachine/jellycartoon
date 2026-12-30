import { beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from './db/schema.ts';
import { family, familyMember, familyPerson, user, wish } from './db/schema.ts';
import { familyScope } from './family-scope.ts';
import type { Kitchen } from './fridge.ts';
import {
	BOOKMARK_VERSION,
	bookmarklet,
	cleanLink,
	costText,
	extraFromText,
	knownShop,
	priceChangeParam,
	priceChangeText,
	priceFromText,
	priceText,
	readPriceChange,
	seenOn,
	shippingFromText,
	shopOf,
	togetherLines,
	togetherTotal,
	wishesSummary,
	type PriceChange
} from '#lib/wishes.ts';
import type { Product } from './wishes.ts';
import { appRole } from './test-roles.ts';

/** Lista de deseos (#586): shops by address, and who sees and writes what, on PGlite as the app's role. */

describe('a link and its shop', () => {
	test('known shops by their name, short links too; any other by its address', () => {
		expect(knownShop('https://www.amazon.es/dp/B0C')).toBe('Amazon');
		expect(knownShop('https://amzn.eu/d/abc')).toBe('Amazon');
		expect(knownShop('https://a.co/d/xyz')).toBe('Amazon');
		expect(knownShop('https://es.aliexpress.com/item/1.html')).toBe('AliExpress');
		expect(knownShop('https://www.ikea.com/es/es/p/billy')).toBe('IKEA');
		expect(knownShop('https://www2.hm.com/es_es/x')).toBe('H&M');
		expect(knownShop('https://www.recetasderechupete.com/x')).toBeNull();
		expect(knownShop('https://notamazon.es.example.com/')).toBeNull();
		expect(shopOf('https://www.tiendita.es/p/1')).toBe('tiendita.es');
		expect(knownShop('ftp://amazon.es/x')).toBeNull();
	});

	test('the link in what was shared, without its #; not a link, null', () => {
		expect(linkOf('Mira esto https://amzn.eu/d/abc#top y más')).toBe('https://amzn.eu/d/abc');
		expect(linkOf('sin enlace')).toBeNull();
		expect(linkOf(null)).toBeNull();
	});

	test('the name from what was shared, without the address nor the shop', () => {
		expect(titleFromShared('Amazon.es: Auriculares Sony WH-1000XM5 https://amzn.eu/d/abc')).toBe(
			'Auriculares Sony WH-1000XM5'
		);
		expect(tidyTitle('Amazon.es: Lámpara de mesa : Hogar y cocina')).toBe('Lámpara de mesa');
		expect(titleFromShared('https://amzn.eu/d/abc')).toBe('');
	});

	test('the name in Amazon’s long address; a page with only the site’s name is not one', () => {
		expect(
			titleFromAddress(
				'https://www.amazon.es/Sony-WH-1000XM5-Auriculares-Inal%C3%A1mbricos/dp/B09XS7JWHH/ref=sr_1_1?th=1'
			)
		).toBe('Sony WH 1000XM5 Auriculares Inalámbricos');
		expect(titleFromAddress('https://www.amazon.es/dp/B09XS7JWHH')).toBe('');
		expect(titleFromAddress('https://amzn.eu/d/abc')).toBe('');
		expect(onlySiteName('Amazon.es', 'https://www.amazon.es/dp/B09XS7JWHH')).toBe(true);
		expect(onlySiteName('Amazon', 'https://www.amazon.es/dp/B09XS7JWHH')).toBe(true);
		expect(onlySiteName('Auriculares Sony', 'https://www.amazon.es/dp/B09XS7JWHH')).toBe(false);
	});

	test('the address kept: Amazon’s by its ASIN, others without what only tracks', () => {
		expect(
			cleanLink(
				'https://www.amazon.es/Sony-WH-1000XM5/dp/b09xs7jwhh/ref=sr_1_1?th=1&psc=1&tag=x-21'
			)
		).toEqual({ url: 'https://www.amazon.es/dp/B09XS7JWHH', key: 'amazon:B09XS7JWHH' });
		expect(cleanLink('https://www.amazon.es/gp/product/B09XS7JWHH?smid=A1').key).toBe(
			'amazon:B09XS7JWHH'
		);
		expect(cleanLink('https://es.aliexpress.com/item/1005006.html?spm=a2g0o&algo_pvid=9')).toEqual({
			url: 'https://es.aliexpress.com/item/1005006.html',
			key: 'aliexpress:1005006'
		});
		expect(
			cleanLink(
				'https://www.ikea.com/es/es/p/billy-00263850/?utm_source=x&fbclid=y&color=blanco#top'
			)
		).toEqual({
			url: 'https://www.ikea.com/es/es/p/billy-00263850/?color=blanco',
			key: 'url:ikea.com/es/es/p/billy-00263850/?color=blanco'
		});
		expect(cleanLink('https://tienda.es/p/1?utm_campaign=z').url).toBe('https://tienda.es/p/1');
	});

	test('the day a price was seen', () => {
		expect(seenOn(new Date(2026, 10, 22, 12))).toBe('el 22 nov');
		expect(seenOn(null)).toBeNull();
	});

	test('prices as pages write them, and as Spain reads them', () => {
		expect(centsOf('29.99')).toBe(2999);
		expect(centsOf(29.9)).toBe(2990);
		expect(centsOf('29,99')).toBe(2999);
		expect(centsOf('1.299,00')).toBeNull();
		expect(centsOf('gratis')).toBeNull();
		expect(centsOf('0')).toBeNull();
		expect(priceText(2999, 'EUR')?.replace(/\s/g, ' ')).toBe('29,99 €');
		expect(priceText(null, 'EUR')).toBeNull();
	});
});

const db = drizzle(new PGlite(), { schema });
const withFamily = familyScope(db, { role: 'app_user' });
// The agenda's people read through the app's database: this one.
mock.module('#lib/server/db/index.ts', () => ({ db }));
// What the agenda brings and the wishes never use: no one is told anything here.
mock.module('#lib/server/inbox.ts', () => ({ tell: async () => {} }));
const {
	addWish,
	buyableWish,
	buyWish,
	unbuyWish,
	addDirectPurchase,
	receivedWish,
	setWishDelivery,
	setWishTracking,
	untrackedBought,
	centsOf,
	addWishFromCard,
	deleteWish,
	describeWishes,
	productFromBrowser,
	proposeWish,
	giveWish,
	linkOf,
	listWishes,
	boughtMonths,
	onlySiteName,
	titleFromAddress,
	titleFromShared,
	tidyTitle,
	setWishPriority,
	shippingOf,
	updateWish,
	watchWishes
} = await import('./wishes.ts');
const { today } = await import('./fridge.ts');
const kitchen = (userId: string, familyId = 'A'): Kitchen => ({
	familyId,
	userId,
	run: (fn) => withFamily(userId, (tx) => fn(tx))
});
const ana = kitchen('ana');
const pepe = kitchen('pepe');
const lucia = kitchen('lucia');
const otro = kitchen('otro', 'B');
const people: Record<string, number> = {};

let made = 0;
/** A different product each time, unless said. */
const product = (title = 'Auriculares', productKey = `amazon:B0C${++made}`): Product => ({
	url: 'https://www.amazon.es/dp/B0C',
	productKey,
	shop: 'Amazon',
	title,
	imageUrl: null,
	priceCents: 2999,
	currency: 'EUR'
});

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../drizzle` });
	await appRole(db);
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
	await db.insert(user).values(
		['ana', 'pepe', 'lucia', 'otro'].map((id) => ({
			id,
			name: id[0]!.toUpperCase() + id.slice(1),
			email: `${id}@test.es`,
			createdAt: new Date(),
			updatedAt: new Date()
		}))
	);
	await db.insert(familyMember).values([
		{ userId: 'ana', familyId: 'A', role: 'admin' },
		{ userId: 'pepe', familyId: 'A', role: 'member' },
		{ userId: 'lucia', familyId: 'A', role: 'peque' },
		{ userId: 'otro', familyId: 'B', role: 'admin' }
	]);
	const rows = await db
		.insert(familyPerson)
		.values([
			{ familyId: 'A', userId: 'ana', name: 'Ana' },
			{ familyId: 'A', userId: 'pepe', name: 'Pepe' },
			{ familyId: 'A', userId: 'lucia', name: 'Lucía' },
			{ familyId: 'A', name: 'Bebé' },
			{ familyId: 'B', userId: 'otro', name: 'Otro' }
		])
		.returning();
	for (const r of rows) people[r.name] = r.id;
});

beforeEach(async () => {
	await db.delete(wish);
});

const titles = async (k: Kitchen, userId: string, kid = false) =>
	(await listWishes(k, userId, kid)).wishes.map((w) => w.title).sort();

describe('whose list', () => {
	test('an adult writes in their own and the children’s, not in another adult’s', async () => {
		expect(await addWish(ana, 'ana', false, people.Ana!, product('De Ana'), null)).toHaveProperty(
			'added'
		);
		expect(
			await addWish(ana, 'ana', false, people.Bebé!, product('Del bebé'), null)
		).toHaveProperty('added');
		expect(
			await addWish(ana, 'ana', false, people.Lucía!, product('De Lucía'), null)
		).toHaveProperty('added');
		expect(await addWish(ana, 'ana', false, people.Pepe!, product('De Pepe'), null)).toEqual({
			refused: true
		});
		// The whole family sees them.
		expect(await titles(pepe, 'pepe')).toEqual(['De Ana', 'De Lucía', 'Del bebé']);
	});

	test('a child sees and writes only in its own', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('De Ana'), null);
		expect(
			await addWish(lucia, 'lucia', true, people.Lucía!, product('Bici'), null)
		).toHaveProperty('added');
		expect(await addWish(lucia, 'lucia', true, people.Bebé!, product('Otra'), null)).toEqual({
			refused: true
		});
		expect(await titles(lucia, 'lucia', true)).toEqual(['Bici']);
		const { people: seen } = await listWishes(lucia, 'lucia', true);
		// Its account's name.
		expect(seen.map((p) => p.name)).toEqual(['Lucia']);
	});

	test('another family sees none of them', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('De Ana'), null);
		expect(await titles(otro, 'otro')).toEqual([]);
		expect(await addWish(otro, 'otro', false, people.Ana!, product('Colado'), null)).toEqual({
			refused: true
		});
	});

	test('corrected and removed only by who writes in that list', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('De Ana'), null);
		const [w] = (await listWishes(ana, 'ana', false)).wishes;
		expect(await updateWish(pepe, 'pepe', false, w!.id, { title: 'Otro', note: null })).toBe(false);
		expect(await deleteWish(pepe, 'pepe', false, w!.id)).toBe(false);
		expect(
			await updateWish(ana, 'ana', false, w!.id, { title: 'Auriculares negros', note: 'Talla M' })
		).toBe(true);
		expect((await listWishes(pepe, 'pepe', false)).wishes[0]).toMatchObject({
			title: 'Auriculares negros',
			note: 'Talla M'
		});
		expect(await deleteWish(ana, 'ana', false, w!.id)).toBe(true);
		expect(await titles(ana, 'ana')).toEqual([]);
	});
});

describe('the same product again', () => {
	test('told it is there, in that person’s list only; its price with the day it was seen', async () => {
		const first = await addWish(
			ana,
			'ana',
			false,
			people.Ana!,
			product('Sony', 'amazon:B09'),
			null
		);
		expect(first).toHaveProperty('added');
		expect(
			await addWish(ana, 'ana', false, people.Ana!, product('Sony otra vez', 'amazon:B09'), null)
		).toEqual({
			already: (first as { added: number }).added,
			change: {
				before: { cents: 2999, currency: 'EUR' },
				now: { cents: 2999, currency: 'EUR' }
			}
		});
		// For someone else, it is another wish.
		expect(
			await addWish(ana, 'ana', false, people.Bebé!, product('Sony', 'amazon:B09'), null)
		).toHaveProperty('added');
		const mine = (await listWishes(ana, 'ana', false)).wishes.filter(
			(w) => w.personId === String(people.Ana)
		);
		expect(mine.map((w) => w.title)).toEqual(['Sony']);
		expect(mine[0]!.priceAt).toBeInstanceOf(Date);
		const noPrice = await addWish(
			ana,
			'ana',
			false,
			people.Ana!,
			{ ...product('Sin precio'), priceCents: null },
			null
		);
		const row = (await listWishes(ana, 'ana', false)).wishes.find(
			(w) => w.id === (noPrice as { added: number }).added
		);
		expect(row!.priceAt).toBeNull();
	});
});

describe('added again: its price', () => {
	const at = (priceCents: number | null, imageUrl: string | null = null) => ({
		...product('Juego', 'url:steam/1'),
		priceCents,
		imageUrl
	});
	const add = (p: Product, who: [Kitchen, string] = [ana, 'ana'], person = people.Ana!) =>
		addWish(who[0], who[1], false, person, p, null);
	const one = async () => (await listWishes(ana, 'ana', false)).wishes[0]!;

	test('brought up to date, or kept if not read; the picture if it had none', async () => {
		await add(at(null));
		expect(await add(at(1999, 'https://x.es/a.jpg'))).toMatchObject({
			change: { before: null, now: { cents: 1999 } }
		});
		expect(await add(at(1399, 'https://x.es/b.jpg'))).toMatchObject({
			change: { before: { cents: 1999 }, now: { cents: 1399 } }
		});
		expect(await add(at(null))).toMatchObject({ change: null });
		expect(await one()).toMatchObject({ priceCents: 1399, imageUrl: 'https://x.es/a.jpg' });
	});

	test('a note if it had none; another one, kept', async () => {
		const noted = (note: string | null) => addWish(ana, 'ana', false, people.Ana!, at(1999), note);
		await noted(null);
		await noted('De segunda mano');
		expect((await one()).note).toBe('De segunda mano');
		await noted('Otra');
		expect((await one()).note).toBe('De segunda mano');
	});

	test('bought by another: kept as it was, but for who it is for, who must not notice', async () => {
		await add(at(1999), [ana, 'ana'], people['Bebé']!);
		await buyWish(ana, 'ana', false, (await one()).id, '2026-11-24');
		expect(await add(at(1399), [pepe, 'pepe'], people['Bebé']!)).toMatchObject({ change: null });
		await db.delete(wish);
		await add(at(1999));
		const { id } = await one();
		await giveWish(pepe, 'pepe', false, id, true);
		await buyWish(pepe, 'pepe', false, id, '2026-11-24');
		expect(await add(at(1399))).toMatchObject({
			already: id,
			change: { before: { cents: 1999 }, now: { cents: 1399 } }
		});
	});

	test('by the bookmark or by hand: not replaced by what the server reads', async () => {
		const marked = (cents: number) => ({ ...at(cents), priceSource: 'marcador' as const });
		await add(at(5854));
		await add(marked(8420));
		expect(await add(at(5854))).toMatchObject({
			change: { before: { cents: 8420 }, now: { cents: 5854 }, kept: true }
		});
		expect((await one()).priceCents).toBe(8420);
		await add(marked(9000));
		const { id } = await one();
		const edit = (price?: { cents: number; currency: string } | null) =>
			updateWish(ana, 'ana', false, id, { title: 'Lámina', note: '55 cm', price });
		// The form sent back as it was: still the bookmark's.
		await edit({ cents: 9000, currency: 'EUR' });
		await add(marked(9100));
		expect((await one()).priceCents).toBe(9100);
		await edit({ cents: 7500, currency: 'EUR' });
		expect(await add(marked(9100))).toMatchObject({ change: { kept: true } });
		expect((await one()).priceCents).toBe(7500);
		await edit();
		expect((await one()).priceCents).toBe(7500);
		// Taken out: the next one read counts.
		await edit(null);
		expect((await one()).priceCents).toBeNull();
		await add(at(5854));
		expect((await one()).priceCents).toBe(5854);
	});

	test('in words, and through an address', () => {
		const said = (c: PriceChange) => priceChangeText(c).replace(/\s/g, ' ');
		const eur = (cents: number) => ({ cents, currency: 'EUR' });
		expect(said({ before: eur(1999), now: eur(1399) })).toBe(
			'precio actualizado, de 19,99 € a 13,99 €'
		);
		expect(said({ before: eur(1399), now: eur(1399) })).toBe('sigue a 13,99 €');
		expect(said({ before: null, now: eur(1399) })).toBe('ahora con precio, 13,99 €');
		expect(said({ before: eur(8420), now: eur(5854), kept: true })).toBe(
			'ahora se lee 58,54 €; se queda en 84,20 €'
		);
		for (const c of [
			{ before: eur(1999), now: eur(1399) },
			{ before: null, now: { cents: 5, currency: null } },
			{ before: eur(8420), now: eur(5854), kept: true }
		])
			expect(readPriceChange(priceChangeParam(c))).toEqual(c);
		expect(readPriceChange('<b>')).toBeNull();
	});

	test('its shipping apart: kept if not read, or said by hand; gone with another currency', async () => {
		const sent = (shippingCents: number | null, more: Partial<Product> = {}) => ({
			...at(522),
			shippingCents,
			...more
		});
		await add(sent(1219));
		expect((await one()).shippingCents).toBe(1219);
		expect(await add(sent(0))).toMatchObject({
			change: { shipping: { before: 1219, now: 0 } }
		});
		await add(sent(null));
		expect((await one()).shippingCents).toBe(0);
		const { id } = await one();
		const edit = (shipping?: number | null) =>
			updateWish(ana, 'ana', false, id, { title: 'Libro', note: null, shipping });
		await edit(300);
		expect(await add(sent(1219))).toMatchObject({
			change: { shipping: { before: 300, now: 1219, kept: true } }
		});
		await edit();
		expect((await one()).shippingCents).toBe(300);
		await add(sent(null, { currency: 'GBP' }));
		expect(await one()).toMatchObject({ currency: 'GBP', shippingCents: null });
		// Read in the currency of the price, though another's was by hand.
		await add(sent(450, { currency: 'GBP' }));
		expect((await one()).shippingCents).toBe(450);
		await edit(null);
		await add(sent(1219, { currency: 'GBP' }));
		expect((await one()).shippingCents).toBe(1219);
	});

	test('its shipping in words, and through an address', () => {
		const eur = (cents: number) => ({ cents, currency: 'EUR' });
		const c = (shipping: PriceChange['shipping'], kept?: true): PriceChange => ({
			before: eur(522),
			now: eur(522),
			...(kept ? { kept } : {}),
			shipping
		});
		const said = (p: PriceChange) => priceChangeText(p).replace(/\s/g, ' ');
		expect(said(c({ before: 1219, now: 0 }))).toBe('sigue a 5,22 €; envío, de 12,19 € a gratis');
		expect(said(c({ before: null, now: 1219 }))).toBe('sigue a 5,22 €; envío, 12,19 €');
		expect(said(c({ before: 5, now: 5 }))).toBe('sigue a 5,22 €');
		for (const p of [
			c({ before: 1219, now: 0 }),
			c({ before: null, now: 1219 }),
			c({ before: 0, now: 7, kept: true }, true)
		])
			expect(readPriceChange(priceChangeParam(p))).toEqual(p);
	});
});

test('what a list has, and what it costs', () => {
	const w = (priceCents: number | null, currency: string | null = 'EUR') => ({
		priceCents,
		currency
	});
	const said = (...list: ReturnType<typeof w>[]) => wishesSummary(list).replace(/\s/g, ' ');
	expect(wishesSummary([], 8)).toBe('0 de 8 productos');
	expect(wishesSummary([w(1000)], 8).replace(/\s/g, ' ')).toBe('1 de 8 productos · 10,00 €');
	expect(said(w(null))).toBe('1 producto · sin precio');
	expect(said(w(1000), w(250, null))).toBe('2 productos · 12,50 €');
	expect(said(w(1000), w(null), w(500, 'GBP'))).toBe(
		'3 productos · 2 con precio, 10,00 € + 5,00 GBP'
	);
});

describe('shipping', () => {
	const es = { shippingDestination: { addressCountry: 'ES' } };
	const rate = (value: unknown, currency = 'EUR') => ({ shippingRate: { value, currency } });
	const CASES: [unknown, number | null][] = [
		[{ ...rate(12.19), ...es }, 1219],
		[rate('0'), 0],
		[
			[
				{ ...rate(3), ...es },
				{ ...rate(9), shippingDestination: { addressCountry: ['FR', 'PT'] } }
			],
			300
		],
		// All of Spain before nowhere said, and before only a part of it.
		[[rate(9), { ...rate(3), shippingDestination: [{ addressCountry: { name: 'ES' } }] }], 300],
		[
			[
				{ ...rate(3), ...es },
				{ ...rate(20), shippingDestination: { addressCountry: 'ES', addressRegion: 'CN' } }
			],
			300
		],
		// Not clear.
		[[rate(3), rate(9)], null],
		[rate(3, 'GBP'), null],
		[{ ...rate(3), shippingDestination: { addressCountry: 'US' } }, null],
		[{ shippingRate: { minValue: 3, maxValue: 9 } }, null],
		[{ ...rate(0), orderValue: { minValue: 30 } }, null],
		[{ ...rate(3), doesNotShip: true }, null],
		[undefined, null]
	];

	test('what the offer says, for Spain, only if clear; the bookmark reads the same', () => {
		for (const [shippingDetails, cents] of CASES) {
			const offers = { price: 5.22, priceCurrency: 'EUR', shippingDetails };
			expect(shippingOf(offers, {}, 'EUR')).toBe(cents);
			let opened = '';
			new Function(
				'document',
				'location',
				'window',
				decodeURIComponent(bookmarklet('https://seilide.app').slice('javascript:'.length))
			)(
				{
					querySelector: () => null,
					querySelectorAll: () => [
						{ textContent: JSON.stringify({ '@type': 'Product', name: 'Libro', offers }) }
					],
					title: 'Libro'
				},
				{ href: 'https://www.iberlibro.com/x/1/bd' },
				{ open: (u: string) => (opened = u) }
			);
			const params = new URL(opened).searchParams;
			expect(productFromBrowser((n) => params.get(n))).toMatchObject({
				priceCents: 522,
				shippingCents: cents,
				shop: 'IberLibro'
			});
		}
	});

	test('as written, and in words', () => {
		expect(shippingFromText('12,19 €')).toEqual({ cents: 1219, currency: 'EUR' });
		expect(shippingFromText('4,99')).toEqual({ cents: 499, currency: null });
		for (const free of ['gratis', '0', '0,00 €', 'Envío gratis'])
			expect(shippingFromText(free)).toEqual({ cents: 0, currency: null });
		for (const none of ['', 'ni idea', null]) expect(shippingFromText(none)).toBeNull();
		const said = (priceCents: number | null, shippingCents?: number | null) =>
			costText({ priceCents, shippingCents, currency: 'EUR' })?.replace(/\s/g, ' ');
		expect(said(522, 1219)).toBe('5,22 € + 12,19 € de envío = 17,41 €');
		expect(said(522, 0)).toBe('5,22 €, envío gratis');
		expect(said(522)).toBe('5,22 €');
		expect(said(null, 499)).toBe('envío: 4,99 €');
		expect(said(null)).toBeUndefined();
		expect(
			wishesSummary([
				{ priceCents: 522, shippingCents: 1219, currency: 'EUR' },
				{ priceCents: 100, shippingCents: 0, currency: 'EUR' }
			]).replace(/\s/g, ' ')
		).toBe('2 productos · 6,22 €, más 12,19 € de envíos');
	});

	test('from the browser, of another currency: not kept', () => {
		const sent: Record<string, string> = {
			url: 'https://tienda.es/p/1',
			titulo: 'Libro',
			precio: '5 €',
			envio: '£4'
		};
		expect(productFromBrowser((n) => sent[n] ?? null)?.shippingCents).toBeNull();
	});
});

describe('«Lo regalo yo»', () => {
	test('seen by everyone but the person it is for', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('De Ana'), null);
		const [w] = (await listWishes(ana, 'ana', false)).wishes;
		expect(await giveWish(pepe, 'pepe', false, w!.id, true)).toBe(true);
		expect((await listWishes(pepe, 'pepe', false)).wishes[0]!.gift).toEqual({
			mine: true,
			name: 'Pepe'
		});
		// Ana, whose wish it is, does not know.
		expect((await listWishes(ana, 'ana', false)).wishes[0]!.gift).toBeNull();
	});

	test('not one’s own, not over another’s, not by a child; given up only by who gives it', async () => {
		await addWish(ana, 'ana', false, people.Bebé!, product('Del bebé'), null);
		await addWish(ana, 'ana', false, people.Ana!, product('De Ana'), null);
		const { wishes } = await listWishes(ana, 'ana', false);
		const baby = wishes.find((w) => w.title === 'Del bebé')!;
		const own = wishes.find((w) => w.title === 'De Ana')!;
		expect(await giveWish(ana, 'ana', false, own.id, true)).toBe(false);
		expect(await giveWish(lucia, 'lucia', true, baby.id, true)).toBe(false);
		expect(await giveWish(ana, 'ana', false, baby.id, true)).toBe(true);
		expect(await giveWish(pepe, 'pepe', false, baby.id, true)).toBe(false);
		expect(await giveWish(pepe, 'pepe', false, baby.id, false)).toBe(false);
		expect(
			(await listWishes(pepe, 'pepe', false)).wishes.find((w) => w.id === baby.id)!.gift
		).toEqual({ mine: false, name: 'Ana' });
		expect(await giveWish(ana, 'ana', false, baby.id, false)).toBe(true);
		expect(
			(await listWishes(pepe, 'pepe', false)).wishes.find((w) => w.id === baby.id)!.gift
		).toBeNull();
	});
});

describe('«Comprado»', () => {
	const seen = async (k: Kitchen, who: string, kid = false) =>
		(await listWishes(k, who, kid)).wishes[0]!;

	test('a child’s: it is the buyer’s gift, and the child does not know', async () => {
		await addWish(ana, 'ana', false, people.Lucía!, product('Bici'), null);
		const { id } = await seen(ana, 'ana');
		expect(await buyableWish(ana, 'ana', false, id)).toMatchObject({
			title: 'Bici',
			mine: false,
			secret: false
		});
		expect(await buyWish(lucia, 'lucia', true, id, '2026-11-24')).toBe(false);
		expect(await buyWish(ana, 'ana', false, id, '2026-11-24')).toBe(true);
		expect(await seen(pepe, 'pepe')).toMatchObject({
			bought: { mine: false, name: 'Ana', on: '2026-11-24' },
			gift: { mine: false, name: 'Ana' },
			buys: false
		});
		expect(await seen(lucia, 'lucia', true)).toMatchObject({ bought: null, gift: null });
		expect(await buyWish(pepe, 'pepe', false, id, '2026-11-24')).toBe(false);
		// Not given up while bought; undone only by who bought it.
		expect(await giveWish(ana, 'ana', false, id, false)).toBe(false);
		expect(await unbuyWish(pepe, 'pepe', id)).toBe(false);
		expect(await unbuyWish(ana, 'ana', id)).toBe(true);
		expect((await seen(ana, 'ana')).bought).toBeNull();
	});

	test('another adult’s: only by who gives it, in secret', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('Reloj', 'reloj'), null);
		const { id } = await seen(pepe, 'pepe');
		expect(await buyWish(pepe, 'pepe', false, id, '2026-11-24')).toBe(false);
		await giveWish(pepe, 'pepe', false, id, true);
		expect((await buyableWish(pepe, 'pepe', false, id))!.secret).toBe(true);
		expect(await buyWish(pepe, 'pepe', false, id, '2026-11-24')).toBe(true);
		expect(await seen(ana, 'ana')).toMatchObject({ bought: null, gift: null, buys: true });
		expect(await describeWishes(ana, 'ana')).not.toContain('comprado');
		expect(await describeWishes(pepe, 'pepe')).toContain('comprado el 2026-11-24');
		// Added again by Ana, it is there: nothing given away.
		expect(
			await addWish(ana, 'ana', false, people.Ana!, product('Reloj', 'reloj'), null)
		).toMatchObject({
			already: id
		});
		// Ana buys it herself: Pepe sees it.
		expect(await buyWish(ana, 'ana', false, id, '2026-11-25')).toBe(true);
		expect((await seen(pepe, 'pepe')).bought).toMatchObject({ mine: false, name: 'Ana' });
	});

	test('one’s own: seen as bought, and may be wanted again', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('Libro', 'libro'), null);
		const { id } = await seen(ana, 'ana');
		expect(await buyWish(otro, 'otro', false, id, '2026-11-24')).toBe(false);
		expect(await buyWish(ana, 'ana', false, id, '2026-11-24')).toBe(true);
		expect(await seen(ana, 'ana')).toMatchObject({
			bought: { mine: true, on: '2026-11-24' },
			gift: null,
			buys: false
		});
		expect(
			await addWish(ana, 'ana', false, people.Ana!, product('Libro', 'libro'), null)
		).toHaveProperty('added');
	});
});

describe('its tracking', () => {
	const seen = async (k: Kitchen, who: string, kid = false) =>
		(await listWishes(k, who, kid)).wishes;
	// The family's day, as the app has it: past midnight there, UTC is still in the day before.
	const day = today();
	const correos =
		'https://www.correos.es/es/es/herramientas/localizador/envios/detalle?tracking-number=LX1';

	test('put by who bought it, seen by who sees it bought; not by the person a gift is for', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('Reloj', 'reloj'), null);
		const [{ id }] = await seen(pepe, 'pepe');
		await giveWish(pepe, 'pepe', false, id!, true);
		await buyWish(pepe, 'pepe', false, id!, day);
		expect(await untrackedBought(pepe, 'pepe')).toMatchObject({
			items: [{ id, title: 'Reloj' }],
			more: false
		});
		// One at a time: «Ver más compras».
		expect((await untrackedBought(pepe, 'pepe', 0)).items).toHaveLength(1);
		expect(await untrackedBought(ana, 'ana')).toEqual({ items: [], more: false });
		expect(await setWishTracking(ana, 'ana', id!, correos)).toBe(false);
		expect(await setWishTracking(pepe, 'pepe', id!, correos)).toBe(true);
		// Preguntar knows it is coming; Ana is told nothing of it.
		expect(await describeWishes(pepe, 'pepe')).toContain('en camino, seguimiento de Correos');
		// Where it comes from: kept on changing its day, gone with its tracking.
		expect(
			await setWishDelivery(pepe, 'pepe', id!, { url: correos, expected: day, origin: 'CN' })
		).toBe(true);
		expect(await setWishDelivery(pepe, 'pepe', id!, { url: correos, expected: day })).toBe(true);
		expect((await seen(pepe, 'pepe'))[0]!.bought?.origin).toBe('CN');
		expect(await describeWishes(pepe, 'pepe')).toContain('enviado desde China');
		expect(await setWishTracking(pepe, 'pepe', id!, correos)).toBe(true);
		expect((await seen(pepe, 'pepe'))[0]!.bought?.origin).toBeNull();
		expect(await setWishDelivery(pepe, 'pepe', id!, { url: correos, expected: null })).toBe(true);
		expect(await describeWishes(ana, 'ana')).not.toContain('en camino');
		expect((await seen(pepe, 'pepe'))[0]!.bought).toMatchObject({
			tracking: { url: correos, carrier: 'Correos' },
			received: null
		});
		// Ana must not learn it is coming.
		expect((await seen(ana, 'ana'))[0]!.bought).toBeNull();
		expect(await untrackedBought(pepe, 'pepe')).toEqual({ items: [], more: false });
		// «Ha llegado», by who bought it.
		expect(await receivedWish(ana, 'ana', id!, day)).toBe(false);
		expect(await receivedWish(pepe, 'pepe', id!, day)).toBe(true);
		expect((await seen(pepe, 'pepe'))[0]!.bought?.received).toBe(day);
		expect(await describeWishes(pepe, 'pepe')).toContain(`ya llegó el ${day}`);
		// Undone: back in the list, without its tracking.
		expect(await unbuyWish(pepe, 'pepe', id!)).toBe(true);
		await buyWish(pepe, 'pepe', false, id!, day);
		expect((await seen(pepe, 'pepe'))[0]!.bought).toMatchObject({ tracking: null, received: null });
	});

	test('the day it comes, by hand: with no tracking too; both cleared, none', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('Libro', 'libro'), null);
		const [{ id }] = await seen(ana, 'ana');
		await buyWish(ana, 'ana', false, id!, day);
		expect(await setWishDelivery(pepe, 'pepe', id!, { url: null, expected: '2026-12-20' })).toBe(
			false
		);
		expect(await setWishDelivery(ana, 'ana', id!, { url: null, expected: '2026-12-20' })).toBe(
			true
		);
		expect((await seen(ana, 'ana'))[0]!.bought).toMatchObject({
			tracking: null,
			expected: '2026-12-20'
		});
		// From the bookmark, a tracking only: the day stays.
		expect(await setWishTracking(ana, 'ana', id!, correos)).toBe(true);
		expect((await seen(ana, 'ana'))[0]!.bought).toMatchObject({
			tracking: { carrier: 'Correos' },
			expected: '2026-12-20'
		});
		await setWishDelivery(ana, 'ana', id!, { url: null, expected: null });
		expect((await seen(ana, 'ana'))[0]!.bought).toMatchObject({ tracking: null, expected: null });
	});

	test('«Otra compra»: into one’s own list as bought, never back into the list', async () => {
		const id = await addDirectPurchase(ana, 'ana', {
			title: '  Cargador   del portátil ',
			shop: '',
			tracking: correos
		});
		const [w] = await seen(ana, 'ana');
		expect(w).toMatchObject({
			id,
			title: 'Cargador del portátil',
			url: '',
			direct: true,
			personId: String(people.Ana),
			bought: { mine: true, on: day, tracking: { carrier: 'Correos' } }
		});
		expect(await unbuyWish(ana, 'ana', id!)).toBe(false);
		// Undone, it is gone: never wished, no list to go back to.
		expect(await deleteWish(ana, 'ana', false, id!)).toBe(true);
		expect(await seen(ana, 'ana')).toEqual([]);
	});

	test('one bought that was wished stays (who gave what): «Deshacer», never deleted', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('Bufanda'), null);
		const [w] = (await listWishes(ana, 'ana', false)).wishes;
		expect(await buyWish(ana, 'ana', false, w!.id, day)).toBe(true);
		expect(await deleteWish(ana, 'ana', false, w!.id)).toBe(false);
		expect(await unbuyWish(ana, 'ana', w!.id)).toBe(true);
		expect(await deleteWish(ana, 'ana', false, w!.id)).toBe(true);
	});
});

describe('for when', () => {
	test('set by who writes in the list, seen by the family; Preguntar is told what is first', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('Libro'), null);
		await addWish(ana, 'ana', false, people.Ana!, product('Cámara'), null);
		await addWish(ana, 'ana', false, people.Ana!, product('Bici'), null);
		const all = (await listWishes(ana, 'ana', false)).wishes;
		const id = (title: string) => all.find((w) => w.title === title)!.id;
		expect(all.every((w) => w.priority === 'pronto')).toBe(true);
		expect(await setWishPriority(pepe, 'pepe', false, id('Libro'), 'primero')).toBe(false);
		expect(await setWishPriority(otro, 'otro', false, id('Libro'), 'primero')).toBe(false);
		expect(await setWishPriority(ana, 'ana', false, id('Libro'), 'primero')).toBe(true);
		expect(await setWishPriority(ana, 'ana', false, id('Bici'), 'mas_adelante')).toBe(true);
		const said = (await describeWishes(pepe, 'pepe')).split('\n');
		expect(said[0]).toContain('«Libro»');
		expect(said[0]).toContain('para: «Lo primero»');
		expect(said[1]).toContain('«Cámara»');
		expect(said[1]).toContain('para: «Pronto»');
		expect(said[2]).toContain('para: «Más adelante»');
	});
});

describe('what Preguntar is told', () => {
	test('by person and shop; the one asking does not learn who gives them theirs', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('Auriculares'), 'Negros');
		await addWish(
			ana,
			'ana',
			false,
			people.Bebé!,
			{ ...product('Peluche'), shop: 'IKEA', priceCents: null },
			null
		);
		const [own] = (await listWishes(ana, 'ana', false)).wishes.filter(
			(w) => w.title === 'Auriculares'
		);
		await giveWish(pepe, 'pepe', false, own!.id, true);
		const toAna = await describeWishes(ana, 'ana');
		expect(toAna).toContain('Ana (quien pregunta): «Auriculares» (Amazon, 29,99');
		expect(toAna).toContain('nota: Negros');
		expect(toAna).not.toContain('lo regala');
		expect(toAna).toContain('Bebé: «Peluche» (IKEA, sin precio)');
		expect(await describeWishes(pepe, 'pepe', { person: 'ana' })).toContain(
			'lo regala quien pregunta'
		);
		expect(await describeWishes(pepe, 'pepe', { shop: 'ikea' })).not.toContain('Auriculares');
		expect(await describeWishes(pepe, 'pepe', { person: 'Juan' })).toContain(
			'No hay nadie llamado'
		);
	});
});

describe('the card in Preguntar', () => {
	const card = (personId: number, personName: string, productKey = 'amazon:CARD1') => ({
		kind: 'deseo' as const,
		...product('Lámpara', productKey),
		personId: String(personId),
		personName,
		added: null,
		already: null
	});

	test('added once; the same product again, «ya estaba»', async () => {
		const first = await addWishFromCard(ana, 'ana', card(people.Ana!, 'Ana'));
		expect('card' in first && first.card.added).toBeGreaterThan(0);
		// Tapped again: nothing new.
		expect(await addWishFromCard(ana, 'ana', 'card' in first ? first.card : card(0, ''))).toEqual(
			first
		);
		const again = await addWishFromCard(ana, 'ana', card(people.Ana!, 'Ana'));
		expect('card' in again && again.card.already).toBe('card' in first ? first.card.added : -1);
		expect(await titles(ana, 'ana')).toEqual(['Lámpara']);
	});

	test('not into another adult’s list, nor proposed for it', async () => {
		expect(await addWishFromCard(ana, 'ana', card(people.Pepe!, 'Pepe'))).toEqual({
			problem: 'En esa lista no puedes añadir'
		});
		expect(
			(await proposeWish(ana, 'ana', { url: 'https://amzn.eu/d/x', person: 'Pepe' })).result
		).toContain('no puede añadir');
		expect((await proposeWish(ana, 'ana', { url: 'no es un enlace' })).result).toContain(
			'no es un enlace'
		);
	});
});

describe('the computer’s bookmark', () => {
	test('prices as people read them', () => {
		expect(priceFromText('29,99 €')).toEqual({ cents: 2999, currency: 'EUR' });
		expect(priceFromText('1.299,00 €')).toEqual({ cents: 129900, currency: 'EUR' });
		expect(priceFromText('$29.99')).toEqual({ cents: 2999, currency: 'USD' });
		expect(priceFromText('35 €')).toEqual({ cents: 3500, currency: 'EUR' });
		expect(priceFromText('')).toBeNull();
		expect(priceFromText('Sin stock')).toBeNull();
	});

	test('what the browser read, checked: the address clean, no picture that is not a web one', () => {
		const sent: Record<string, string> = {
			url: 'https://www.amazon.es/Sony/dp/B09XS7JWHH?th=1',
			titulo: '  Auriculares   Sony  ',
			precio: '29,99 €',
			foto: 'javascript:alert(1)'
		};
		expect(productFromBrowser((n) => sent[n] ?? null)).toEqual({
			url: 'https://www.amazon.es/dp/B09XS7JWHH',
			productKey: 'amazon:B09XS7JWHH',
			shop: 'Amazon',
			title: 'Auriculares Sony',
			imageUrl: null,
			priceCents: 2999,
			currency: 'EUR',
			shippingCents: null,
			priceSource: 'marcador'
		});
		// Only the site's name, or nothing: not read, the page is asked for instead.
		expect(productFromBrowser((n) => ({ ...sent, titulo: 'Amazon.es' })[n] ?? null)).toBeNull();
		expect(productFromBrowser((n) => (n === 'url' ? sent.url! : null))).toBeNull();
	});

	test('its code changed, its version too: then both here', async () => {
		const source = await Bun.file(`${import.meta.dir}/../wishes.ts`).text();
		const code = source
			.split('\n')
			.filter((l) =>
				/^(const (PAGE_TEXT|NEAR_PRICE|SHIPPING|ORDERS|BOOK_ORDERS|ISBN) = |\tconst code = )/.test(
					l
				)
			)
			.join('\n');
		const hash = new Bun.CryptoHasher('sha256').update(code).digest('hex').slice(0, 12);
		expect({ version: BOOKMARK_VERSION, hash }).toEqual({ version: 7, hash: 'ac7ee684498e' });
	});

	test('run on an Amazon page, it opens Seilide with its name, price and picture', () => {
		const els: Record<string, unknown> = {
			'#productTitle': { textContent: '  Auriculares Sony  ' },
			'#landingImage': { dataset: { oldHires: 'https://m.media-amazon.com/x.jpg' } }
		};
		let opened = '';
		const run = new Function(
			'document',
			'location',
			'window',
			decodeURIComponent(bookmarklet('https://seilide.app').slice('javascript:'.length))
		);
		run(
			{
				querySelector: (s: string) => els[s] ?? null,
				querySelectorAll: (s: string) =>
					s.startsWith('.a-price')
						? [
								{
									getClientRects: () => [{}],
									querySelector: () => ({ textContent: '29,99 €' })
								}
							]
						: [],
				title: 'Amazon.es'
			},
			{ href: 'https://www.amazon.es/dp/B09XS7JWHH?th=1' },
			{ open: (u: string) => (opened = u) }
		);
		const asked = new URL(opened);
		expect(asked.origin + asked.pathname).toBe('https://seilide.app/compartido/enlace');
		expect(Object.fromEntries(asked.searchParams)).toEqual({
			envio: '',
			url: 'https://www.amazon.es/dp/B09XS7JWHH?th=1',
			v: String(BOOKMARK_VERSION),
			titulo: 'Auriculares Sony',
			precio: '29,99 €',
			foto: 'https://m.media-amazon.com/x.jpg'
		});
	});

	test('«📥 A Seilide» (#633): it says whether the page has a recipe, and the feed it links to', () => {
		let opened = '';
		const scripts = [
			{ textContent: '{"@context":"https://schema.org","@type":["Recipe"],"name":"Pan"}' }
		];
		new Function(
			'document',
			'location',
			'window',
			decodeURIComponent(bookmarklet('https://seilide.app').slice('javascript:'.length))
		)(
			{
				querySelector: (s: string) =>
					s.includes('application/rss+xml') ? { href: 'https://cocina.es/feed.xml' } : null,
				querySelectorAll: (s: string) => (s.includes('ld+json') ? scripts : []),
				title: 'Pan de masa madre'
			},
			{ href: 'https://cocina.es/pan' },
			{ open: (u: string) => (opened = u) }
		);
		const asked = new URL(opened).searchParams;
		expect(asked.get('receta')).toBe('1');
		expect(asked.get('feed')).toBe('https://cocina.es/feed.xml');
		expect(asked.get('titulo')).toBe('Pan de masa madre');
	});

	test('run on a page whose offers say no price, from its og: tags', () => {
		const meta = (n: string) => `meta[property="${n}"],meta[name="${n}"]`;
		const els: Record<string, unknown> = {
			[meta('og:price:amount')]: { content: '113.26' },
			[meta('og:price:currency')]: { content: 'GBP' }
		};
		const offers: Record<string, unknown>[] = [{ '@type': 'Offer', availability: 'InStock' }];
		const run = () => {
			let opened = '';
			new Function(
				'document',
				'location',
				'window',
				decodeURIComponent(bookmarklet('https://seilide.app').slice('javascript:'.length))
			)(
				{
					querySelector: (s: string) => els[s] ?? null,
					querySelectorAll: () => [
						{ textContent: JSON.stringify({ '@type': 'Product', name: 'Camiseta', offers }) }
					],
					title: 'x'
				},
				{ href: 'https://www.nbastore.eu/es/x' },
				{ open: (u: string) => (opened = u) }
			);
			return new URL(opened).searchParams.get('precio');
		};
		expect(run()).toBe('113.26 £');
		// Not in the first offer, but in another's specification.
		offers.push({ priceSpecification: { price: 99.5, priceCurrency: 'EUR' } });
		expect(run()).toBe('99.5 €');
	});

	test('made to measure: the price in the button that adds it to the cart', () => {
		const button = (textContent: string, shown = true) => ({
			textContent,
			getClientRects: () => (shown ? [{}] : [])
		});
		const run = (buttons: unknown[]) => {
			let opened = '';
			new Function(
				'document',
				'location',
				'window',
				decodeURIComponent(bookmarklet('https://seilide.app').slice('javascript:'.length))
			)(
				{
					querySelector: (s: string) =>
						s.includes('"product:price:amount"') ? { content: '58.54' } : null,
					querySelectorAll: (s: string) => (s.startsWith('button') ? buttons : []),
					title: 'Composition 8'
				},
				{ href: 'https://www.topartprint.com/x' },
				{ open: (u: string) => (opened = u) }
			);
			return new URL(opened).searchParams.get('precio');
		};
		const add = '\n  Add to Cart\n  €84.20\n';
		expect(run([button('Buscar'), button(add)])).toBe('€84.20');
		expect(run([button('Añadir a la cesta 1.084,20 €')])).toBe('1.084,20 €');
		// Another tab's, hidden; not worked out yet; or several: the page's own.
		expect(run([button('Add to Cart €99', false), button(add)])).toBe('€84.20');
		expect(run([button('Add to Cart €0')])).toBe('58.54 €');
		expect(run([button(add), button('Add to cart €12')])).toBe('58.54 €');
	});

	test('run on Steam, from its microdata', () => {
		const inside = '[itemtype*="schema.org/Product"] ';
		const els: Record<string, unknown> = {
			[`${inside}[itemprop="price"]`]: { content: '13,99' },
			[`${inside}[itemprop="priceCurrency"]`]: { content: 'EUR' }
		};
		let opened = '';
		new Function(
			'document',
			'location',
			'window',
			decodeURIComponent(bookmarklet('https://seilide.app').slice('javascript:'.length))
		)(
			{
				querySelector: (s: string) => els[s] ?? null,
				querySelectorAll: () => [],
				title: 'Stardew Valley en Steam'
			},
			{ href: 'https://store.steampowered.com/app/413150/Stardew_Valley/' },
			{ open: (u: string) => (opened = u) }
		);
		expect(new URL(opened).searchParams.get('precio')).toBe('13,99 €');
	});

	test('run on Amazon, the price of the buying option chosen; second-hand, in the note', () => {
		const price = (off: string, shown: string, seen = true) => ({
			getClientRects: () => (seen ? [{}] : []),
			querySelector: (s: string) => ({ textContent: s === '.a-offscreen' ? off : shown })
		});
		const row = (id: string, title: string, prices: unknown[]) => ({
			id,
			querySelectorAll: () => prices,
			querySelector: () => ({ textContent: title })
		});
		const run = (chosen: unknown) => {
			let opened = '';
			new Function(
				'document',
				'location',
				'window',
				decodeURIComponent(bookmarklet('https://seilide.app').slice('javascript:'.length))
			)(
				{
					querySelector: (s: string) => (s.includes('a-accordion-active') ? chosen : null),
					querySelectorAll: () => [],
					title: 'Libro'
				},
				{ href: 'https://www.amazon.es/dp/B09XS7JWHH' },
				{ open: (u: string) => (opened = u) }
			);
			const asked = new URL(opened).searchParams;
			return [asked.get('precio'), asked.get('nota')];
		};
		// As Amazon has it: one hidden, and the one seen blank but for its pieces.
		expect(
			run(
				row('usedAccordionRow', 'De segunda mano: buen estado', [
					price('26,83€', '26,83€', false),
					price(' ', '26,83€'),
					price('87,32 €', '87,32', false)
				])
			)
		).toEqual(['26,83€', 'De segunda mano: buen estado']);
		expect(run(row('newAccordionRow_0', 'Comprar nuevo', [price('87,32€', '87,32€')]))).toEqual([
			'87,32€',
			null
		]);
	});

	test('a page that says no picture (Kobo): the one seen with its name, else the biggest', () => {
		const img = (src: string, alt: string, width: number, height: number, inside = '') => ({
			src,
			alt,
			getBoundingClientRect: () => ({ width, height, top: 100 }),
			getClientRects: () => [{}],
			closest: (s: string) => (inside && s.split(',').includes(inside) ? {} : null)
		});
		const run = (images: unknown[]) => {
			let opened = '';
			new Function(
				'document',
				'location',
				'window',
				'scrollY',
				decodeURIComponent(bookmarklet('https://seilide.app').slice('javascript:'.length))
			)(
				{
					querySelector: (s: string) =>
						s === 'h1' ? { textContent: ' A la sombra  de las espadas ' } : null,
					querySelectorAll: (s: string) => (s === 'img' ? images : []),
					title: 'A la sombra de las espadas eBook'
				},
				{ href: 'https://www.kobo.com/es/es/ebook/a-la-sombra-de-las-espadas' },
				{ open: (u: string) => (opened = u) },
				0
			);
			return new URL(opened).searchParams.get('foto');
		};
		const other = img('https://cdn.example/otra.jpg', 'Otra', 400, 400);
		const badge = img('https://cdn.example/app.svg', 'Google Play', 159, 47);
		const footer = img('https://cdn.example/pie.jpg', '', 900, 900, 'footer');
		const alt = 'A la sombra de las espadas - eBook de Tom Holland';
		const cover = img('https://cdn.example/portada.jpg', alt, 244, 380);
		expect(run([badge, other, footer, cover])).toBe('https://cdn.example/portada.jpg');
		expect(run([badge, footer, other])).toBe('https://cdn.example/otra.jpg');
		expect(run([badge, footer])).toBe('');
	});

	test('run on another shop, from its schema.org Product', () => {
		const ld = {
			textContent: JSON.stringify({
				'@graph': [
					{ '@type': 'WebPage' },
					{
						'@type': 'Product',
						name: 'Estantería Billy',
						image: ['https://ikea.example/billy.jpg'],
						offers: { price: '59.99', priceCurrency: 'EUR' }
					}
				]
			})
		};
		let opened = '';
		new Function(
			'document',
			'location',
			'window',
			decodeURIComponent(bookmarklet('https://seilide.app').slice('javascript:'.length))
		)(
			{ querySelector: () => null, querySelectorAll: () => [ld], title: 'Billy | IKEA' },
			{ href: 'https://www.ikea.com/es/es/p/billy-00263850/' },
			{ open: (u: string) => (opened = u) }
		);
		const read = Object.fromEntries(new URL(opened).searchParams);
		expect(read).toMatchObject({
			titulo: 'Estantería Billy',
			precio: '59.99 €',
			foto: 'https://ikea.example/billy.jpg'
		});
		expect(priceFromText(read.precio)).toEqual({ cents: 5999, currency: 'EUR' });
	});
});

describe('told to the open pages', () => {
	test('each change, to that family only; nothing for what is refused', async () => {
		let told = 0;
		let others = 0;
		const stop = [watchWishes('A', () => told++), watchWishes('B', () => others++)];
		const steps = async (n: number, what: Promise<unknown>) => {
			told = 0;
			await what;
			expect(told).toBe(n);
		};
		await steps(1, addWish(ana, 'ana', false, people.Ana!, product('Libro'), null));
		const id = (await listWishes(ana, 'ana', false)).wishes[0]!.id;
		await steps(0, addWish(ana, 'ana', false, people.Pepe!, product('Colado'), null));
		await steps(1, updateWish(ana, 'ana', false, id, { title: 'Otro', note: null }));
		await steps(1, setWishPriority(ana, 'ana', false, id, 'primero'));
		await steps(0, giveWish(ana, 'ana', false, id, true));
		await steps(1, giveWish(pepe, 'pepe', false, id, true));
		await steps(1, buyWish(pepe, 'pepe', false, id, '2026-11-25'));
		await steps(0, unbuyWish(ana, 'ana', id));
		await steps(1, unbuyWish(pepe, 'pepe', id));
		await steps(0, deleteWish(pepe, 'pepe', false, id));
		await steps(1, deleteWish(ana, 'ana', false, id));
		expect(others).toBe(0);
		stop.forEach((s) => s());
		await steps(0, addWish(ana, 'ana', false, people.Ana!, product('Libro'), null));
	});
});

describe('«IVA y otros»', () => {
	test('as written, an amount or a percentage of the price with its shipping', () => {
		expect(extraFromText('1,34 €', null)).toEqual({ cents: 134, currency: 'EUR' });
		expect(extraFromText('1,34', 1741)).toEqual({ cents: 134, currency: null });
		expect(extraFromText('4 %', 1741)).toEqual({ cents: 70, currency: null });
		expect(extraFromText('10,5%', 1000)).toEqual({ cents: 105, currency: null });
		for (const none of ['', '0', '0 %', null]) expect(extraFromText(none, 1)?.cents).toBe(0);
		expect(extraFromText('4 %', null)).toBeNull();
		for (const bad of ['ni idea', '400 %', '4 % 2']) expect(extraFromText(bad, 100)).toBeNull();
	});

	test('in the total and in the sum', () => {
		const said = (priceCents: number | null, shippingCents: number | null, extraCents: number) =>
			costText({ priceCents, shippingCents, extraCents, currency: 'EUR' })?.replace(/\s/g, ' ');
		expect(said(522, 1219, 70)).toBe('5,22 € + 12,19 € de envío + 0,70 € de IVA y otros = 18,11 €');
		expect(said(522, 0, 21)).toBe('5,22 € + 0,21 € de IVA y otros = 5,43 €, envío gratis');
		expect(said(522, null, 21)).toBe('5,22 € + 0,21 € de IVA y otros = 5,43 €');
		expect(said(null, null, 21)).toBe('IVA y otros: 0,21 €');
		expect(
			wishesSummary([
				{ priceCents: 522, shippingCents: 1219, extraCents: 70, currency: 'EUR' },
				{ priceCents: 100, currency: 'EUR' }
			]).replace(/\s/g, ' ')
		).toBe('2 productos · 6,22 €, más 12,19 € de envíos y 0,70 € de IVA y otros');
	});

	test('gone, and said, when the price it was for changes; kept while it does not', async () => {
		const book = (priceCents: number | null, shippingCents: number | null = 1219): Product => ({
			...product('Libro', 'amazon:IVA'),
			priceCents,
			currency: 'EUR',
			shippingCents,
			priceSource: 'marcador'
		});
		const add = (p: Product) => addWish(ana, 'ana', false, people.Ana!, p, null);
		const one = async () => (await listWishes(ana, 'ana', false)).wishes[0]!;
		await add(book(522));
		const { id } = await one();
		await updateWish(ana, 'ana', false, id, { title: 'Libro', note: null, extra: 70 });
		expect((await one()).extraCents).toBe(70);
		await add(book(522));
		await add(book(null, null));
		await updateWish(ana, 'ana', false, id, { title: 'Libro', note: null });
		expect((await one()).extraCents).toBe(70);
		const again = await add(book(600));
		expect(again).toMatchObject({ change: { extraGone: 70 } });
		expect((await one()).extraCents).toBeNull();
		const change = (again as { change: PriceChange }).change;
		expect(readPriceChange(priceChangeParam(change))).toEqual(change);
		expect(priceChangeText(change).replace(/\s/g, ' ')).toBe(
			'precio actualizado, de 5,22 € a 6,00 €; se quita el IVA y otros apuntado (0,70 €), que era para lo de antes'
		);
		// Its shipping too is part of what it was for.
		await updateWish(ana, 'ana', false, id, { title: 'Libro', note: null, extra: 72 });
		expect(await add(book(600, 300))).toMatchObject({ change: { extraGone: 72 } });
	});

	test('bought: kept with one’s own; in another’s it would tell them', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('Libro'), null);
		const { id } = (await listWishes(ana, 'ana', false)).wishes[0]!;
		const extra = async () => (await listWishes(ana, 'ana', false)).wishes[0]!.extraCents;
		expect(await giveWish(pepe, 'pepe', false, id, true)).toBe(true);
		expect(await buyWish(pepe, 'pepe', false, id, '2026-11-25', 134)).toBe(true);
		expect(await extra()).toBeNull();
		expect(await buyWish(ana, 'ana', false, id, '2026-11-25', 134)).toBe(true);
		expect(await extra()).toBe(134);
	});
});

describe('several bought together', () => {
	const w = (title: string, priceCents: number | null, more = {}) => ({
		title,
		priceCents,
		currency: 'EUR',
		shippingCents: null,
		extraCents: null,
		...more
	});
	const a = w('Rosa', 522, { shippingCents: 1219, extraCents: 70 });
	const b = w('Cien', 500, { shippingCents: 300 });
	const said = (list: Parameters<typeof togetherLines>[0], total: number) =>
		togetherLines(list, total).map((l) => `${l.text} ${l.amount}`);

	test('what they cost, all in; not known, or in another currency, none', () => {
		expect(togetherTotal([a, b])).toBe(2611);
		expect(togetherTotal([a, w('x', null)])).toBeNull();
		expect(togetherTotal([a, w('x', 100, { currency: 'USD' })])).toBeNull();
	});

	test('its lines add up to what was paid', () => {
		expect(said([a, b], 2611)).toEqual(['Rosa 522', 'Cien 500', 'Envío 1519', 'IVA y otros 70']);
		expect(said([a, b], 2700).at(-1)).toBe('Sin repartir 89');
		expect(said([a, b], 2600).at(-1)).toBe('Descuento -11');
		// The only one not known, what is left.
		expect(said([a, w('x', null)], 3000)).toEqual([
			'Rosa 522',
			'x 1189',
			'Envío 1219',
			'IVA y otros 70'
		]);
		expect(said([w('x', null), w('y', null)], 900)).toEqual(['x 0', 'y 0', 'Sin repartir 900']);
		for (const total of [1, 2611, 5000])
			expect(togetherLines([a, b], total).reduce((s, l) => s + l.amount, 0)).toBe(total);
	});
});

describe('Comprados by year and month, and found by words (#631)', () => {
	test('only the period asked, all the ones not bought, and never a gift for the one looking', async () => {
		const add = async (k: Kitchen, userId: string, personId: number, title: string) => {
			const done = await addWish(k, userId, false, personId, product(title), null);
			if (!('added' in done)) throw new Error('Sin añadir');
			return (await listWishes(k, userId, false)).wishes.find((w) => w.title === title)!.id;
		};
		await add(ana, 'ana', people.Ana!, 'Pendiente');
		await buyWish(ana, 'ana', false, await add(ana, 'ana', people.Bebé!, 'Cuna'), '2026-10-03');
		await buyWish(ana, 'ana', false, await add(ana, 'ana', people.Bebé!, 'Sonajero'), '2026-11-20');
		await buyWish(ana, 'ana', false, await add(ana, 'ana', people.Bebé!, 'Trona'), '2025-12-24');
		// Pepe gives Ana hers, in secret: to Ana, not bought, whatever the period.
		const surprise = await add(ana, 'ana', people.Ana!, 'Sorpresa');
		await giveWish(pepe, 'pepe', false, surprise, true);
		expect(await buyWish(pepe, 'pepe', false, surprise, '2025-05-05')).toBe(true);

		const of = async (k: Kitchen, userId: string, only: Parameters<typeof listWishes>[3]) =>
			(await listWishes(k, userId, false, only)).wishes
				.map((w) => `${w.title}${w.bought ? ` ${w.bought.on}` : ''}`)
				.sort();
		expect(await of(ana, 'ana', { from: '2026-01-01', to: '2026-12-31', text: null })).toEqual([
			'Cuna 2026-10-03',
			'Pendiente',
			'Sonajero 2026-11-20',
			'Sorpresa'
		]);
		expect(await of(ana, 'ana', { from: '2026-11-01', to: '2026-11-30', text: null })).toEqual([
			'Pendiente',
			'Sonajero 2026-11-20',
			'Sorpresa'
		]);
		// Words, in any year; accents aside.
		expect(await of(ana, 'ana', { from: null, to: null, text: 'TRÓNA' })).toEqual([
			'Pendiente',
			'Sorpresa',
			'Trona 2025-12-24'
		]);
		// Pepe sees what he bought, in its year.
		expect(await of(pepe, 'pepe', { from: '2025-01-01', to: '2025-12-31', text: null })).toContain(
			'Sorpresa 2025-05-05'
		);

		expect(await boughtMonths(ana, 'ana', false)).toEqual([
			{ month: '2026-11', count: 1 },
			{ month: '2026-10', count: 1 },
			{ month: '2025-12', count: 1 }
		]);
		expect(await boughtMonths(pepe, 'pepe', false)).toEqual([
			{ month: '2026-11', count: 1 },
			{ month: '2026-10', count: 1 },
			{ month: '2025-12', count: 1 },
			{ month: '2025-05', count: 1 }
		]);
	});
});

test('a Steam wish says its game’s number to the AI: which one, when two share a name (#711)', async () => {
	// A Steam game, by its number: which one it is when there are two of a name (#711).
	await addWish(
		ana,
		'ana',
		false,
		people.Ana!,
		{
			...product('Resident Evil 4', 'steam:254700'),
			url: 'https://store.steampowered.com/app/254700/Resident_Evil_4/',
			shop: 'Steam'
		},
		null
	);
	expect(await describeWishes(ana, 'ana', { shop: 'Steam' })).toContain('; Steam app 254700');
});

describe('Amazon’s orders into the wishes (#756)', async () => {
	const { proposeOrders } = await import('./shop-orders.ts');
	const asin = (n: number) => `B0ORDER${String(n).padStart(3, '0')}`;
	const order = (
		products: string[],
		delivery: { expected: string | null; received: string | null } | null,
		day = '2026-12-05',
		tracking: string | null = 'https://www.amazon.es/progress-tracker/package?orderId=1'
	) => ({
		number: '404-1111111-2222222',
		day,
		totalCents: 2500,
		shop: 'Amazon',
		host: 'www.amazon.es',
		shipments: [
			{
				said: '',
				note: '',
				delivery,
				tracking,
				products: products.map((a) => ({
					asin: a,
					title: `Producto ${a}`,
					keys: [`amazon:${a}`],
					priceCents: null
				}))
			}
		]
	});
	const kinds = async (k: Kitchen, userId: string, o: ReturnType<typeof order>) =>
		(await proposeOrders(k, userId, [o]))[0]!.shipments[0]!.products.map((p) =>
			p.proposals.map((x) => ('wish' in x ? `${x.kind} ${x.wish.title}` : x.kind))
		);
	const coming = { expected: '2026-12-10', received: null };

	test('its wishes to buy, the rest to follow as another purchase while not come', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('Mío', `amazon:${asin(1)}`), null);
		await addWish(ana, 'ana', false, people.Bebé!, product('Del bebé', `amazon:${asin(2)}`), null);
		expect(await kinds(ana, 'ana', order([asin(1), asin(2), asin(3)], coming))).toEqual([
			['comprar Mío'],
			['comprar Del bebé'],
			['otra']
		]);
		// Come: nothing to follow.
		expect(
			await kinds(ana, 'ana', order([asin(3)], { expected: null, received: '2026-12-07' }))
		).toEqual([[]]);
		// Another family's orders find none of them.
		expect(await kinds(otro, 'otro', order([asin(1)], coming))).toEqual([['otra']]);
	});

	test('another adult’s, given by them, said to be secret; one per order', async () => {
		await addWish(pepe, 'pepe', false, people.Pepe!, product('De Pepe', `amazon:${asin(4)}`), null);
		// Only once «Lo regalo yo», as in «Comprado».
		expect(await kinds(ana, 'ana', order([asin(4)], coming))).toEqual([['otra']]);
		const [mine] = (await listWishes(pepe, 'pepe', false)).wishes;
		expect(await giveWish(ana, 'ana', false, mine!.id, true)).toBe(true);
		const [o] = await proposeOrders(ana, 'ana', [
			order([asin(4)], coming),
			order([asin(4)], coming)
		]);
		const x = o!.shipments[0]!.products[0]!.proposals[0]!;
		expect(x).toMatchObject({
			kind: 'comprar',
			chosen: true,
			wish: { title: 'De Pepe', secret: true }
		});
		const [, second] = await proposeOrders(ana, 'ana', [
			order([asin(4)], coming),
			order([asin(4)], coming)
		]);
		expect(second!.shipments[0]!.products[0]!.proposals).toEqual([
			{ kind: 'otra', key: '404-1111111-2222222:0:0' }
		]);
	});

	test('bought by them near the order’s day: brought up to date, or already so', async () => {
		await addWish(ana, 'ana', false, people.Ana!, product('Mío', `amazon:${asin(5)}`), null);
		const [w] = (await listWishes(ana, 'ana', false)).wishes;
		expect(await buyWish(ana, 'ana', false, w!.id, '2026-12-05')).toBe(true);
		expect(await kinds(ana, 'ana', order([asin(5)], coming))).toEqual([['actualizar Mío']]);
		await setWishDelivery(ana, 'ana', w!.id, {
			url: 'https://www.amazon.es/progress-tracker/package?orderId=1',
			expected: '2026-12-10'
		});
		expect(await kinds(ana, 'ana', order([asin(5)], coming))).toEqual([['al-dia Mío']]);
		expect(
			await kinds(ana, 'ana', order([asin(5)], { expected: null, received: '2026-12-09' }))
		).toEqual([['actualizar Mío']]);
		// Bought long before: this order is another purchase of it.
		expect(await kinds(ana, 'ana', order([asin(5)], coming, '2026-11-01'))).toEqual([['otra']]);
		// Bought by Ana as their own: Pepe neither buys nor updates it.
		expect(await kinds(pepe, 'pepe', order([asin(5)], coming))).toEqual([['otra']]);
	});

	test('another purchase from an order keeps its product, so it is found the next time', async () => {
		const id = await addDirectPurchase(ana, 'ana', {
			title: 'Cuerda',
			shop: 'Amazon',
			tracking: null,
			expected: '2026-12-10',
			url: `https://www.amazon.es/dp/${asin(6)}`,
			on: '2026-12-05'
		});
		expect(id).toBeGreaterThan(0);
		expect(await kinds(ana, 'ana', order([asin(6)], coming, '2026-12-05', null))).toEqual([
			['al-dia Cuerda']
		]);
		expect(
			await kinds(ana, 'ana', order([asin(6)], { expected: null, received: '2026-12-08' }))
		).toEqual([['actualizar Cuerda']]);
	});

	const bookOrder = (title: string, isbn: string | null) => ({
		number: '779651680',
		day: '2026-12-05',
		totalCents: 523,
		shop: 'IberLibro',
		host: 'www.iberlibro.com',
		shipments: [
			{
				said: 'Enviado',
				note: '',
				delivery: coming,
				tracking: null,
				products: [
					{
						title,
						keys: isbn ? [`isbn:${isbn}`] : [],
						priceCents: 523,
						asin: null
					}
				]
			}
		]
	});

	test('a book wished in Amazon is found bought in IberLibro by its ISBN', async () => {
		// Amazon's ASIN for this book is its ISBN-10.
		await addWish(ana, 'ana', false, people.Ana!, product('Mentes', 'amazon:0140228675'), null);
		const order = bookOrder('Minds, Brains and Science', '9780140228670');
		order.shipments[0]!.products[0]!.keys.push('amazon:0140228675');
		expect(await kinds(ana, 'ana', order as never)).toEqual([['comprar Mentes']]);
	});

	test('the bookmark keeps a book outside Amazon by its ISBN', () => {
		const sent: Record<string, string> = {
			url: 'https://www.iberlibro.com/servlet/BookDetailsPL?bi=123',
			titulo: 'Minds, Brains and Science',
			isbn: '0-14-022867-5'
		};
		expect(productFromBrowser((n) => sent[n] ?? null)?.productKey).toBe('isbn:9780140228670');
		// On Amazon, its ASIN as always.
		sent.url = 'https://www.amazon.es/dp/0140228675';
		expect(productFromBrowser((n) => sent[n] ?? null)?.productKey).toBe('amazon:0140228675');
	});

	test('with no name of its own, wishes whose name looks like it are offered, none chosen', async () => {
		await addWish(
			ana,
			'ana',
			false,
			people.Ana!,
			product('Minds, Brains and Science - Searle'),
			null
		);
		await addWish(ana, 'ana', false, people.Ana!, product('Una taza'), null);
		const [o] = await proposeOrders(ana, 'ana', [
			bookOrder('Minds, Brains and Science (Pelican)', null) as never
		]);
		expect(o!.shipments[0]!.products[0]!.proposals).toMatchObject([
			{
				kind: 'comprar',
				chosen: false,
				guess: true,
				wish: { title: 'Minds, Brains and Science - Searle' }
			},
			{ kind: 'otra' }
		]);
	});
});
