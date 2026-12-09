import {
	and,
	count,
	desc,
	eq,
	gte,
	inArray,
	isNotNull,
	isNull,
	lte,
	ne,
	or,
	sql
} from 'drizzle-orm';
import { agendaPeople, personOf } from '#lib/server/agenda/agenda.ts';
import { expense, familyPerson, user, wish } from '#lib/server/db/schema.ts';
import { likeOf, plain, plainText } from '#lib/server/expenses/plain.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import type { Tool } from '#lib/server/openrouter.ts';
import { FetchError, fetchPublic } from '#lib/server/public-fetch.ts';
import { countryName, trackingLabel, trackingNumberOf } from '#lib/tracking.ts';
import { isbnOf } from '#lib/shop-orders.ts';
import { addDays } from 'comun/agenda.ts';
import { today } from '#lib/server/fridge.ts';
import { clean, findOfType, readPage } from '#lib/server/recipes/schema-org.ts';
import {
	cleanLink,
	knownShop,
	MAX_WISH_NOTE,
	MAX_WISH_TITLE,
	MAX_WISH_URL,
	costText,
	priceFromText,
	sameCurrency,
	shippingFromText,
	seenOn,
	shopOf,
	steamApp,
	WISH_PRIORITIES,
	WISH_PRIORITY_LABELS,
	PRICE_SOURCES,
	type Price,
	type PriceChange,
	type PriceSource,
	type WishCard,
	type WishPriority
} from '#lib/wishes.ts';

/**
 * Lista de deseos (#586): each person's, seen by the whole family. An adult writes in their own
 * and in the children's (the people without an account, or with a child's); in another adult's,
 * only «Lo regalo yo», which the person it is for never sees. A child sees and writes in its own.
 */

const listeners = new Map<string, Set<() => void>>();

/** The family's open pages, told when any wish changes; not which: each loads what it may see. */
export function watchWishes(familyId: string, listener: () => void) {
	const set = listeners.get(familyId) ?? new Set();
	set.add(listener);
	listeners.set(familyId, set);
	return () => {
		set.delete(listener);
		if (!set.size && listeners.get(familyId) === set) listeners.delete(familyId);
	};
}

/** Once it is in the database: they load it again at once. */
function changed(familyId: string) {
	for (const listener of listeners.get(familyId) ?? []) listener();
}

const USER_AGENT = 'Seilide/1.0 (https://github.com/yellowmachine/jellycartoon)';
const MAX_PAGE_BYTES = 5_000_000;

export interface Product {
	/** Clean (cleanLink): without tracking, Amazon's as /dp/<ASIN>. */
	url: string;
	/** The same for one product however it was shared. */
	productKey: string;
	shop: string;
	title: string;
	imageUrl: string | null;
	priceCents: number | null;
	currency: string | null;
	/** What sending it costs, in that currency: 0, free; not said, not known. */
	shippingCents?: number | null;
	/** Who read it; not said, the server. */
	priceSource?: PriceSource;
}

/** A link's address, or null: http(s) only, without its #. */
export function linkOf(address: unknown) {
	if (typeof address !== 'string') return null;
	const found = address.match(/https?:\/\/\S+/)?.[0];
	if (!found || found.length > MAX_WISH_URL) return null;
	try {
		const url = new URL(found);
		url.hash = '';
		return url.href;
	} catch {
		return null;
	}
}

/**
 * What came with the link when shared, as its name: the text without the address nor the shop's
 * name before a colon («Amazon.es: …»).
 */
export function titleFromShared(text: string | null | undefined) {
	const said = (text ?? '')
		.replace(/https?:\/\/\S+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	return tidyTitle(said);
}

/** «Amazon.es: Auriculares Sony : Electrónica» → «Auriculares Sony». */
export function tidyTitle(title: string) {
	return title
		.replace(/^(amazon|aliexpress)(\.[a-z.]+)?\s*[:|-]\s*/i, '')
		.replace(/\s+:\s+[^:]{1,40}$/, '')
		.trim()
		.slice(0, MAX_WISH_TITLE);
}

/**
 * The product's name in its address, where the shop writes it: Amazon's long links
 * (`/Sony-WH-1000XM5-Auriculares/dp/B09…`, the one copied on a computer). Empty if there is none.
 */
export function titleFromAddress(address: string) {
	let path: string;
	try {
		path = new URL(address).pathname;
	} catch {
		return '';
	}
	const slug = path.match(/\/([^/]+)\/(?:dp|gp\/product)\/[A-Z0-9]{10}(?:[/?]|$)/i)?.[1];
	if (!slug) return '';
	let words: string;
	try {
		words = decodeURIComponent(slug);
	} catch {
		return '';
	}
	words = words
		.replace(/[-_+]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	return /\p{L}{3}/u.test(words) ? words.slice(0, MAX_WISH_TITLE) : '';
}

/**
 * A page's title that is only its site's name («Amazon.es»): what a shop that will not answer a
 * server shows instead of the product (Amazon's, with a 200), not a product's name.
 */
export const onlySiteName = (title: string, address: string) =>
	/^(www\.)?[\p{L}\d-]+(\.[a-z]{2,})+$/iu.test(title.trim()) ||
	title.trim().toLowerCase() === shopOf(address).toLowerCase();

/** schema.org's `image`: a string, a list, or an ImageObject. */
function imageOf(value: unknown, base: string): string | null {
	const first = Array.isArray(value) ? value[0] : value;
	const raw =
		typeof first === 'string'
			? first
			: first && typeof first === 'object'
				? (first as Record<string, unknown>).url
				: null;
	if (typeof raw !== 'string' || !raw) return null;
	try {
		const url = new URL(raw, base);
		return /^https?:$/.test(url.protocol) ? url.href : null;
	} catch {
		return null;
	}
}

/** «29.99», 29.99, «29,99»: in cents; null if it is not a price. */
export function centsOf(value: unknown): number | null {
	const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value : '';
	const plain = text.trim().replace(/\s/g, '');
	if (!/^\d+([.,]\d{1,2})?$/.test(plain)) return null;
	const cents = Math.round(Number(plain.replace(',', '.')) * 100);
	return cents > 0 && cents < 100_000_000 ? cents : null;
}

type Node = Record<string, unknown>;
const nodes = (v: unknown) =>
	[v].flat().filter((n): n is Node => Boolean(n) && typeof n === 'object');

const SPAIN = ['es', 'esp', 'spain', 'españa'];

/** 2, a shipping to all of Spain; 1, to nowhere said; 0, elsewhere, or only to a part of it. */
function reach(details: Node) {
	const destinations = nodes(details.shippingDestination);
	if (!destinations.length) return 1;
	return destinations.some(
		(d) =>
			!(d.addressRegion || d.postalCode || d.postalCodePrefix || d.postalCodeRange) &&
			[d.addressCountry].flat().some((c) => {
				const node = nodes(c)[0];
				return SPAIN.includes(
					String(node ? (node.name ?? node.identifier) : c)
						.trim()
						.toLowerCase()
				);
			})
	)
		? 2
		: 0;
}

/**
 * What its offer says sending it to Spain costs (schema.org `shippingDetails`), in cents: 0, free;
 * null if it is not clear: several that differ, with conditions, or in another currency. The
 * bookmark's is the same (lib/wishes.ts SHIPPING).
 */
export function shippingOf(offer: Node, product: Node, currency: string | null): number | null {
	const own = nodes(offer.shippingDetails);
	const all = (own.length ? own : nodes(product.shippingDetails))
		.filter((d) => String(d.doesNotShip) !== 'true')
		.map((details) => ({ details, to: reach(details) }));
	const best = all.some((a) => a.to === 2) ? 2 : 1;
	const costs = new Set<number | null>(
		all
			.filter((a) => a.to === best)
			.map(({ details: d }) => {
				const rates = nodes(d.shippingRate);
				const rate = rates[0];
				if (rates.length !== 1 || d.shippingConditions || d.orderValue || d.weight) return null;
				if (typeof rate!.currency === 'string' && !sameCurrency(rate!.currency, currency))
					return null;
				const plain = String(rate!.value ?? '').trim();
				if (!/^\d+([.,]\d{1,2})?$/.test(plain)) return null;
				const cents = Math.round(Number(plain.replace(',', '.')) * 100);
				return cents < 100_000_000 ? cents : null;
			})
	);
	return costs.size === 1 ? [...costs][0]! : null;
}

/** A Product's first price: in its offers (one, a list, an AggregateOffer), or their specification; and its shipping. */
function priceOf(product: Record<string, unknown>) {
	for (const offer of nodes(product.offers))
		for (const o of [offer, ...nodes(offer.priceSpecification)]) {
			const cents = centsOf(o.price) ?? centsOf(o.lowPrice);
			if (cents === null) continue;
			const said = o.priceCurrency ?? offer.priceCurrency;
			const currency = typeof said === 'string' ? said : null;
			return { cents, currency, shipping: shippingOf(offer, product, currency) };
		}
	return null;
}

/**
 * The product at that address: its page read for its schema.org Product, or its og:… tags. A shop
 * that will not answer a server (Amazon: a page with only its name, asking to use its API): with
 * what was shared with it as its name, or the one in its address, and its shop by where its short
 * link led.
 */
export async function readProduct(address: string, shared: string | null): Promise<Product> {
	const fallback = titleFromShared(shared);
	let page;
	try {
		page = await fetchPublic(address, {
			headers: {
				'User-Agent': USER_AGENT,
				Accept: 'text/html,application/xhtml+xml',
				'Accept-Language': 'es-ES,es;q=0.9'
			},
			maxBytes: MAX_PAGE_BYTES
		});
	} catch (err) {
		const url = err instanceof FetchError && err.url ? (linkOf(err.url) ?? address) : address;
		const kept = cleanLink(url);
		return {
			url: kept.url,
			productKey: kept.key,
			shop: shopOf(url),
			title: fallback || titleFromAddress(url) || titleFromAddress(address) || shopOf(url),
			imageUrl: null,
			priceCents: null,
			currency: null
		};
	}
	const url = linkOf(page.url) ?? address;
	const read = /html/i.test(page.contentType) ? await readPage(page.body) : null;
	const product = read
		? (findOfType(read.jsonLd, 'Product') ?? findOfType(read.jsonLd, 'ProductGroup'))
		: null;
	const offer = product ? priceOf(product) : null;
	const metaCents = read
		? centsOf(read.meta['product:price:amount'] ?? read.meta['og:price:amount'])
		: null;
	// Its microdata: «13,99» in its attribute, or «13,99 €» as its text.
	const said = read?.microdata.price ?? null;
	const microCents = centsOf(said) ?? priceFromText(said)?.cents ?? null;
	const pageTitle = tidyTitle(clean(product?.name) || read?.title || '');
	const title =
		(pageTitle && (product || !onlySiteName(pageTitle, url)) ? pageTitle : '') ||
		fallback ||
		titleFromAddress(url) ||
		titleFromAddress(address) ||
		shopOf(url);
	const kept = cleanLink(url);
	return {
		url: kept.url,
		productKey: kept.key,
		shop: shopOf(url),
		title,
		imageUrl: (product && imageOf(product.image, url)) ?? imageOf(read?.imageUrl, url),
		priceCents: offer?.cents ?? metaCents ?? microCents,
		currency:
			offer?.currency ??
			(metaCents !== null
				? (read?.meta['product:price:currency'] ?? read?.meta['og:price:currency'] ?? null)
				: microCents !== null
					? (read?.microdata.currency ?? priceFromText(said)?.currency ?? null)
					: null),
		shippingCents: offer?.shipping ?? null
	};
}

export interface WishPerson {
	id: string;
	name: string;
	kid: boolean;
	emoji: string | null;
	color: string | null;
	/** The one looking. */
	me: boolean;
	/** They may add, correct and remove in it. */
	writes: boolean;
}

export interface WishView {
	id: number;
	personId: string;
	url: string;
	shop: string;
	title: string;
	imageUrl: string | null;
	priceCents: number | null;
	currency: string | null;
	/** In that currency: 0, free; null, not known. */
	shippingCents: number | null;
	/** «IVA y otros». */
	extraCents: number | null;
	/** When the price was seen. */
	priceAt: Date | null;
	note: string | null;
	priority: WishPriority;
	/** «Lo regalo yo»: by whom, and whether by the one looking; null for the person it is for. */
	gift: { mine: boolean; name: string } | null;
	/**
	 * «Comprado»: null also for the person it is for, if another bought it. With its tracking (the
	 * carrier's page, and who it is) and the day it came («Ha llegado»).
	 */
	bought: {
		mine: boolean;
		name: string;
		on: string;
		expenseId: number | null;
		/** `number`: in its address, to copy when it is opened (some pages lose it). */
		tracking: { url: string; carrier: string; number: string | null } | null;
		/** When the shop said it comes. */
		expected: string | null;
		/** Where it was sent from: an ISO code, «DE». */
		origin: string | null;
		received: string | null;
	} | null;
	/** «Otra compra»: never wished, only bought to follow it; no product's page. */
	direct: boolean;
	/** Whether the one looking may say «Comprado». */
	buys: boolean;
}

/** A wish the one looking may say «Comprado» of: an adult; theirs, a child's, or one they give. */
function mayBuy(
	w: typeof wish.$inferSelect,
	userId: string,
	kid: boolean,
	person: WishPerson | undefined
) {
	if (kid || !person) return false;
	// Their own, also when another bought it in secret: it looks to them as not bought.
	if (person.me) return !w.boughtOn || w.boughtBy !== userId;
	if (w.boughtOn) return false;
	return w.giftBy ? w.giftBy === userId : person.writes;
}

/** Whose lists the one looking sees, and in which they write. */
async function viewer(k: Kitchen, userId: string, kid: boolean) {
	const [people, mine] = await Promise.all([agendaPeople(k), personOf(k, userId)]);
	const all: WishPerson[] = people.map((p) => ({
		...p,
		me: p.id === mine,
		writes: p.id === mine || (!kid && p.kid)
	}));
	return { people: kid ? all.filter((p) => p.me) : all, mine };
}

/**
 * Of the bought ones, only these (#631): bought between two days (both included, either may be
 * missing), with words in their title or shop. The rest are left out, so the page does not grow
 * with the years.
 */
export interface BoughtOnly {
	from: string | null;
	to: string | null;
	text: string | null;
}

const boughtMatches = (w: { title: string; shop: string; on: string }, only: BoughtOnly) =>
	(!only.from || w.on >= only.from) &&
	(!only.to || w.on <= only.to) &&
	(!only.text || plainText(`${w.title} ${w.shop}`).includes(plainText(only.text)));

/**
 * The family's wishes as the one looking may see them, the newest first. With `only`, of the
 * bought, those; the ones not bought, all (a gift for them, bought in secret, too: to them, not
 * bought).
 */
export async function listWishes(
	k: Kitchen,
	userId: string,
	kid: boolean,
	only: BoughtOnly | null = null
) {
	const { people, mine } = await viewer(k, userId, kid);
	const shown = new Set(people.map((p) => p.id));
	const words = only?.text ? plain(likeOf(only.text)) : null;
	const rows = await k.run((tx) =>
		tx
			.select()
			.from(wish)
			.where(
				only
					? or(
							isNull(wish.boughtOn),
							// Their own, also bought: one by another looks to them as not bought.
							mine ? eq(wish.personId, Number(mine)) : undefined,
							and(
								only.from ? gte(wish.boughtOn, only.from) : undefined,
								only.to ? lte(wish.boughtOn, only.to) : undefined,
								words
									? or(
											sql`${plain(wish.title)} like ${words}`,
											sql`${plain(wish.shop)} like ${words}`
										)
									: undefined
							) ?? sql`true`
						)
					: undefined
			)
			.orderBy(desc(wish.createdAt), desc(wish.id))
	);
	const names = new Map((await accountNames(k)).map((a) => [a.userId, a.name]));
	const wishes: WishView[] = rows
		.filter((w) => shown.has(String(w.personId)))
		.map((w) => ({
			id: w.id,
			personId: String(w.personId),
			url: w.url,
			// Kept by its address, when it was not known yet: with the rest of its shop's.
			shop: (w.shop.includes('.') && knownShop(w.url)) || w.shop,
			title: w.title,
			imageUrl: w.imageUrl,
			priceCents: w.priceCents,
			currency: w.currency,
			shippingCents: w.shippingCents,
			extraCents: w.extraCents,
			priceAt: w.priceAt,
			note: w.note,
			priority: w.priority,
			gift:
				String(w.personId) === mine || kid || !w.giftBy
					? null
					: { mine: w.giftBy === userId, name: names.get(w.giftBy) ?? 'Alguien' },
			bought:
				!w.boughtOn || ((kid || String(w.personId) === mine) && w.boughtBy !== userId)
					? null
					: {
							mine: w.boughtBy === userId,
							name: names.get(w.boughtBy ?? '') ?? 'Alguien',
							on: w.boughtOn,
							expenseId: w.expenseId,
							tracking: w.trackingUrl
								? {
										url: w.trackingUrl,
										carrier: trackingLabel(w.trackingUrl),
										number: trackingNumberOf(w.trackingUrl)
									}
								: null,
							expected: w.expectedOn,
							origin: w.originCountry,
							received: w.receivedOn
						},
			direct: w.direct,
			buys: mayBuy(
				w,
				userId,
				kid,
				people.find((p) => p.id === String(w.personId))
			)
		}));
	return {
		people,
		wishes: only
			? wishes.filter(
					(w) => !w.bought || boughtMatches({ title: w.title, shop: w.shop, on: w.bought.on }, only)
				)
			: wishes
	};
}

/**
 * How many were bought each month (#631), of those the one looking sees as bought: never a gift for
 * them. The newest first: «2026-11».
 */
export async function boughtMonths(k: Kitchen, userId: string, kid: boolean) {
	const mine = await personOf(k, userId);
	const month = sql<string>`to_char(${wish.boughtOn}, 'YYYY-MM')`;
	const rows = await k.run((tx) =>
		tx
			.select({ month, count: count() })
			.from(wish)
			.where(
				and(
					isNotNull(wish.boughtOn),
					kid
						? and(eq(wish.personId, Number(mine)), eq(wish.boughtBy, userId))
						: mine
							? or(ne(wish.personId, Number(mine)), eq(wish.boughtBy, userId))
							: undefined
				)
			)
			.groupBy(month)
			.orderBy(desc(month))
	);
	return rows.map((r) => ({ month: r.month, count: Number(r.count) }));
}

/** The day a wish was bought, as the one looking sees it: null, not bought (to them). */
export async function boughtDayOf(k: Kitchen, userId: string, kid: boolean, id: number) {
	const { wishes } = await listWishes(k, userId, kid, { from: null, to: null, text: null });
	return wishes.find((w) => w.id === id)?.bought?.on ?? null;
}

/** The totals of the expenses bought wishes are in, for what was spent. */
export async function expenseTotals(k: Kitchen, ids: number[]) {
	if (!ids.length) return {};
	const rows = await k.run((tx) =>
		tx
			.select({ id: expense.id, total: expense.total })
			.from(expense)
			.where(inArray(expense.id, ids))
	);
	return Object.fromEntries(rows.map((r) => [r.id, r.total])) as Record<number, number>;
}

/** The family's people with an account: whose name a «Lo regalo yo» carries. */
function accountNames(k: Kitchen) {
	return k.run((tx) =>
		tx
			.select({ userId: user.id, name: user.name })
			.from(familyPerson)
			.innerJoin(user, eq(user.id, familyPerson.userId))
	);
}

/** Whether the one looking writes in that person's list. */
async function writesIn(k: Kitchen, userId: string, kid: boolean, personId: number) {
	const { people } = await viewer(k, userId, kid);
	return people.some((p) => p.id === String(personId) && p.writes);
}

/** The person a wish is for; null if it is not there. */
async function wishPerson(k: Kitchen, id: number) {
	const [row] = await k.run((tx) =>
		tx.select({ personId: wish.personId }).from(wish).where(eq(wish.id, id))
	);
	return row?.personId ?? null;
}

/**
 * A product into that person's list: `added`; `refused` if the one looking may not write in it;
 * `already`, with the one there, if the same product (by its key) is in that list: its price
 * brought up to date if it was read now (`change`), and its picture or note if it had none; not its
 * name, nor another note, which may have been corrected.
 */
export async function addWish(
	k: Kitchen,
	userId: string,
	kid: boolean,
	personId: number,
	product: Product,
	note: string | null
): Promise<
	{ added: number } | { refused: true } | { already: number; change: PriceChange | null }
> {
	const { people } = await viewer(k, userId, kid);
	const person = people.find((p) => p.id === String(personId) && p.writes);
	if (!person) return { refused: true };
	let touched = false;
	const done = await k.run(async (tx) => {
		const [there] = await tx
			.select()
			.from(wish)
			.where(
				and(
					eq(wish.personId, personId),
					eq(wish.productKey, product.productKey),
					// Bought by the one adding it, it may be wanted again; by another, it may be a surprise.
					or(isNull(wish.boughtOn), isNull(wish.boughtBy), ne(wish.boughtBy, userId))
				)
			);
		if (there) {
			// Bought: as it was noted. Not so for the person it is for, who must not learn it was.
			if (there.boughtOn && !person.me) return { already: there.id, change: null };
			const now =
				product.priceCents === null
					? null
					: { cents: product.priceCents, currency: product.currency };
			const rank = (s: PriceSource) => PRICE_SOURCES.indexOf(s);
			// By hand, or by the bookmark: not replaced by what the page says to the server.
			const source = product.priceSource ?? 'servidor';
			const kept = there.priceCents !== null && rank(source) < rank(there.priceSource);
			// Its shipping, in the currency its price ends in; one not read now, kept as it was, unless
			// the price changes its currency.
			const currency = now && !kept ? now.currency : there.currency;
			const sameMoney = sameCurrency(there.currency, currency);
			const wasSent = sameMoney ? there.shippingCents : null;
			const sent =
				product.shippingCents != null &&
				(product.priceCents === null || sameCurrency(product.currency, currency))
					? product.shippingCents
					: null;
			const keptSent = wasSent !== null && rank(source) < rank(there.shippingSource);
			// «IVA y otros» was for the price and the shipping there were.
			const priceNow = now && !kept ? now.cents : there.priceCents;
			const sentNow = sent !== null && !keptSent ? sent : sameMoney ? there.shippingCents : null;
			const extraGone =
				there.extraCents &&
				there.priceCents !== null &&
				(!sameMoney || priceNow !== there.priceCents || sentNow !== there.shippingCents)
					? there.extraCents
					: null;
			const set = {
				...(extraGone ? { extraCents: null } : {}),
				...(sent !== null && !keptSent
					? { shippingCents: sent, shippingSource: source }
					: sameMoney
						? {}
						: { shippingCents: null, shippingSource: 'servidor' as const }),
				...(now && !kept
					? {
							priceCents: now.cents,
							currency: now.currency,
							priceSource: source,
							priceAt: new Date()
						}
					: {}),
				...(!there.note && note?.trim() ? { note: note.trim().slice(0, MAX_WISH_NOTE) } : {}),
				...(!there.imageUrl && product.imageUrl ? { imageUrl: product.imageUrl } : {})
			};
			if (Object.keys(set).length) {
				await tx.update(wish).set(set).where(eq(wish.id, there.id));
				touched = true;
			}
			return {
				already: there.id,
				change: now && {
					before:
						there.priceCents === null
							? null
							: { cents: there.priceCents, currency: there.currency },
					now,
					...(kept ? { kept } : {}),
					...(sent !== null
						? { shipping: { before: wasSent, now: sent, ...(keptSent ? { kept: true } : {}) } }
						: {}),
					...(extraGone ? { extraGone } : {})
				}
			};
		}
		const [made] = await tx
			.insert(wish)
			.values({
				familyId: k.familyId,
				personId,
				...product,
				shippingSource: product.priceSource ?? 'servidor',
				title: product.title.slice(0, MAX_WISH_TITLE),
				priceAt: product.priceCents !== null ? new Date() : null,
				note: note?.trim().slice(0, MAX_WISH_NOTE) || null,
				addedBy: userId
			})
			.returning({ id: wish.id });
		touched = true;
		return { added: made!.id };
	});
	if (touched) changed(k.familyId);
	return done;
}

/** Its name, note, price, shipping and extra (not said, as it was; null, none) corrected; false if it is not there or not theirs to write. */
export async function updateWish(
	k: Kitchen,
	userId: string,
	kid: boolean,
	id: number,
	change: {
		title: string;
		note: string | null;
		price?: Price | null;
		/** In its price's currency. */
		shipping?: number | null;
		/** As its shipping. */
		extra?: number | null;
	}
) {
	const personId = await wishPerson(k, id);
	if (personId === null || !(await writesIn(k, userId, kid, personId))) return false;
	const title = change.title.trim().slice(0, MAX_WISH_TITLE);
	if (!title) return false;
	const { price, shipping, extra } = change;
	await k.run(async (tx) => {
		const [w] = await tx.select().from(wish).where(eq(wish.id, id));
		// The same one sent back with the form: still said by who said it, then.
		const same =
			price === undefined ||
			(price === null ? w?.priceCents === null : price.cents === w?.priceCents);
		await tx
			.update(wish)
			.set({
				title,
				note: change.note?.trim().slice(0, MAX_WISH_NOTE) || null,
				...(extra === undefined ? {} : { extraCents: extra || null }),
				...(shipping === undefined || shipping === w?.shippingCents
					? {}
					: {
							shippingCents: shipping,
							shippingSource: shipping === null ? ('servidor' as const) : ('mano' as const)
						}),
				...(same
					? {}
					: {
							priceCents: price?.cents ?? null,
							currency: price?.currency ?? null,
							priceSource: price ? ('mano' as const) : ('servidor' as const),
							priceAt: price ? new Date() : null
						})
			})
			.where(eq(wish.id, id));
	});
	changed(k.familyId);
	return true;
}

/** For when it is; false if it is not there or not theirs to write. */
export async function setWishPriority(
	k: Kitchen,
	userId: string,
	kid: boolean,
	id: number,
	priority: WishPriority
) {
	const personId = await wishPerson(k, id);
	if (personId === null || !(await writesIn(k, userId, kid, personId))) return false;
	await k.run((tx) => tx.update(wish).set({ priority }).where(eq(wish.id, id)));
	changed(k.familyId);
	return true;
}

export async function deleteWish(k: Kitchen, userId: string, kid: boolean, id: number) {
	const personId = await wishPerson(k, id);
	if (personId === null || !(await writesIn(k, userId, kid, personId))) return false;
	// One bought stays, the house's memory (who gave what; «Deshacer» puts it back on the list):
	// only a purchase never wished (always in one's own list) is gone, undone by who bought it.
	const gone = await k.run((tx) =>
		tx
			.delete(wish)
			.where(
				and(
					eq(wish.id, id),
					or(isNull(wish.boughtOn), and(eq(wish.direct, true), eq(wish.boughtBy, userId)))
				)
			)
			.returning({ id: wish.id })
	);
	if (!gone.length) return false;
	changed(k.familyId);
	return true;
}

/**
 * «Lo regalo yo» (`on`), or no longer: by an adult, for someone else, and not over another's.
 * False if it cannot be.
 */
export async function giveWish(k: Kitchen, userId: string, kid: boolean, id: number, on: boolean) {
	if (kid) return false;
	const personId = await wishPerson(k, id);
	if (personId === null || String(personId) === (await personOf(k, userId))) return false;
	const [done] = await k.run((tx) =>
		tx
			.update(wish)
			.set({ giftBy: on ? userId : null })
			.where(
				and(
					eq(wish.id, id),
					isNull(wish.boughtOn),
					on ? isNull(wish.giftBy) : eq(wish.giftBy, userId)
				)
			)
			.returning({ id: wish.id })
	);
	if (done) changed(k.familyId);
	return Boolean(done);
}

/**
 * For a shop's orders (#756): the wishes of these products (`productKey`: «amazon:<ASIN>»,
 * «isbn:<13>») that the one looking may buy, or that they bought, and every other one not bought
 * yet (to be found by its name). Not for children.
 */
export async function wishesForOrders(k: Kitchen, userId: string, keys: string[]) {
	const { people } = await viewer(k, userId, false);
	const rows = await k.run((tx) =>
		tx
			.select()
			.from(wish)
			.where(or(isNull(wish.boughtOn), keys.length ? inArray(wish.productKey, keys) : undefined))
			.orderBy(desc(wish.createdAt), desc(wish.id))
	);
	return rows.flatMap((w) => {
		const person = people.find((p) => p.id === String(w.personId));
		if (!person) return [];
		const buys = mayBuy(w, userId, false, person);
		const mine = Boolean(w.boughtOn) && w.boughtBy === userId;
		if (!buys && !mine) return [];
		return [
			{
				id: w.id,
				key: w.productKey,
				title: w.title,
				person: person.name,
				me: person.me,
				priceCents: w.priceCents,
				currency: w.currency,
				shippingCents: w.shippingCents,
				extraCents: w.extraCents,
				/** Another adult's: its name is not said in Dinero, which they see. */
				secret: !person.me && !person.kid,
				bought:
					mine && !buys
						? {
								on: w.boughtOn!,
								tracking: w.trackingUrl,
								expected: w.expectedOn,
								received: w.receivedOn
							}
						: null
			}
		];
	});
}

/** What «Comprado» needs of a wish; null if it is not there or not theirs to buy. */
export async function buyableWish(k: Kitchen, userId: string, kid: boolean, id: number) {
	const { people } = await viewer(k, userId, kid);
	const [w] = await k.run((tx) => tx.select().from(wish).where(eq(wish.id, id)));
	const person = people.find((p) => p.id === String(w?.personId));
	if (!w || !person || !mayBuy(w, userId, kid, person)) return null;
	return {
		title: w.title,
		shop: (w.shop.includes('.') && knownShop(w.url)) || w.shop,
		priceCents: w.priceCents,
		currency: w.currency,
		shippingCents: w.shippingCents,
		extraCents: w.extraCents,
		mine: person.me,
		/** Another adult's: its name is not said in Dinero, which they see. */
		secret: !person.me && !person.kid
	};
}

/**
 * «Comprado», the day `on`: for another, it is their gift. False if it cannot be, or someone was
 * first. `extra`, its «IVA y otros»: kept only in one's own, as in another's it would tell them.
 */
export async function buyWish(
	k: Kitchen,
	userId: string,
	kid: boolean,
	id: number,
	on: string,
	extra?: number
) {
	const found = await buyableWish(k, userId, kid, id);
	if (!found) return false;
	const [done] = await k.run((tx) =>
		tx
			.update(wish)
			.set({
				boughtOn: on,
				boughtBy: userId,
				expenseId: null,
				...(found.mine && extra !== undefined ? { extraCents: extra || null } : {}),
				...(found.mine ? {} : { giftBy: userId })
			})
			.where(
				and(
					eq(wish.id, id),
					// One's own may be bought in secret by another: theirs counts.
					found.mine
						? undefined
						: and(isNull(wish.boughtOn), or(isNull(wish.giftBy), eq(wish.giftBy, userId)))
				)
			)
			.returning({ id: wish.id })
	);
	if (done) changed(k.familyId);
	return Boolean(done);
}

/** What it is in Dinero. */
export async function setWishExpense(k: Kitchen, userId: string, id: number, expenseId: number) {
	await k.run((tx) =>
		tx
			.update(wish)
			.set({ expenseId })
			.where(and(eq(wish.id, id), eq(wish.boughtBy, userId)))
	);
	changed(k.familyId);
}

/** Bought wishes followed this long, at most: an order comes in days, not months. */
export const TRACKING_DAYS = 90;
/** Offered to take a tracking, at most: the newest bought. */
export const UNTRACKED_SHOWN = 12;
/** «Ver más compras» shows this many at most. */
export const UNTRACKED_MAX = 120;
/** How far back «¿De qué compra es?» looks: a slow order from abroad, a late e-mail. */
const UNTRACKED_DAYS = 365;

/**
 * Its tracking page (lib/tracking.ts) and the day it is expected (either may be null: none), by who
 * bought it; false if it is not there or not theirs. Given one, not come yet.
 */
export async function setWishDelivery(
	k: Kitchen,
	userId: string,
	id: number,
	/** `origin`: where it comes from; left out, as it was (the same page, its day changed). */
	delivery: { url: string | null; expected: string | null; origin?: string | null }
) {
	const [done] = await k.run((tx) =>
		tx
			.update(wish)
			.set({
				trackingUrl: delivery.url,
				expectedOn: delivery.expected,
				...(delivery.origin !== undefined ? { originCountry: delivery.origin } : {}),
				...(delivery.url || delivery.expected ? { receivedOn: null } : {})
			})
			.where(and(eq(wish.id, id), eq(wish.boughtBy, userId), isNotNull(wish.boughtOn)))
			.returning({ id: wish.id })
	);
	if (done) changed(k.familyId);
	return Boolean(done);
}

/** Its tracking only, kept with the day it is expected (from the bookmark or a share). */
export async function setWishTracking(
	k: Kitchen,
	userId: string,
	id: number,
	url: string,
	origin: string | null = null
) {
	const [done] = await k.run((tx) =>
		tx
			.update(wish)
			.set({ trackingUrl: url, originCountry: origin, receivedOn: null })
			.where(and(eq(wish.id, id), eq(wish.boughtBy, userId), isNotNull(wish.boughtOn)))
			.returning({ id: wish.id })
	);
	if (done) changed(k.familyId);
	return Boolean(done);
}

/** «Ha llegado» (`on`), or not yet (null), by who bought it; false if it is not there or not theirs. */
export async function receivedWish(k: Kitchen, userId: string, id: number, on: string | null) {
	const [done] = await k.run((tx) =>
		tx
			.update(wish)
			.set({ receivedOn: on })
			.where(and(eq(wish.id, id), eq(wish.boughtBy, userId), isNotNull(wish.boughtOn)))
			.returning({ id: wish.id })
	);
	if (done) changed(k.familyId);
	return Boolean(done);
}

/**
 * What a tracking pasted or brought may be of: what they bought lately, with none yet and not come,
 * the newest first.
 */
export async function untrackedBought(k: Kitchen, userId: string, shown = UNTRACKED_SHOWN) {
	const limit = Math.min(Math.max(shown, 1), UNTRACKED_MAX);
	const rows = await k.run((tx) =>
		tx
			.select({ id: wish.id, title: wish.title, shop: wish.shop, url: wish.url, on: wish.boughtOn })
			.from(wish)
			.where(
				and(
					eq(wish.boughtBy, userId),
					isNull(wish.trackingUrl),
					isNull(wish.receivedOn),
					gte(wish.boughtOn, addDays(today(), -UNTRACKED_DAYS))
				)
			)
			.orderBy(desc(wish.boughtOn), desc(wish.id))
			// One more than shown: whether there are more, without counting them.
			.limit(limit + 1)
	);
	return {
		items: rows.slice(0, limit).map((r) => ({
			id: r.id,
			title: r.title,
			shop: (r.shop.includes('.') && knownShop(r.url)) || r.shop,
			on: r.on!
		})),
		more: rows.length > limit
	};
}

/**
 * «Otra compra»: an order that was never a wish, into their own list as bought today by them, with
 * its tracking, only to follow it. Null if they have no list (no person in the family). From an
 * Amazon order (#756): its product's page, so it is found again the next time, and the day it was
 * bought.
 */
export async function addDirectPurchase(
	k: Kitchen,
	userId: string,
	bought: {
		title: string;
		shop: string;
		tracking: string | null;
		expected?: string | null;
		origin?: string | null;
		url?: string;
		/** Its name in the wishes without a page: a book's ISBN («isbn:<13>»). */
		productKey?: string | null;
		on?: string;
	}
) {
	const mine = await personOf(k, userId);
	if (!mine) return null;
	const title = bought.title.replace(/\s+/g, ' ').trim().slice(0, MAX_WISH_TITLE);
	if (!title) return null;
	const [made] = await k.run((tx) =>
		tx
			.insert(wish)
			.values({
				familyId: k.familyId,
				personId: Number(mine),
				url: bought.url ? cleanLink(bought.url).url : '',
				productKey: bought.url ? cleanLink(bought.url).key : (bought.productKey ?? null),
				shop: bought.shop.replace(/\s+/g, ' ').trim().slice(0, 100),
				title,
				addedBy: userId,
				boughtOn: bought.on ?? today(),
				boughtBy: userId,
				trackingUrl: bought.tracking,
				expectedOn: bought.expected ?? null,
				originCountry: bought.origin ?? null,
				direct: true
			})
			.returning({ id: wish.id })
	);
	changed(k.familyId);
	return made!.id;
}

/** «Deshacer», by who bought it: back in the list. Its expense stays in Dinero. */
export async function unbuyWish(k: Kitchen, userId: string, id: number) {
	const [done] = await k.run((tx) =>
		tx
			.update(wish)
			.set({
				boughtOn: null,
				boughtBy: null,
				expenseId: null,
				trackingUrl: null,
				originCountry: null,
				receivedOn: null
			})
			// «Otra compra» was never wished: not into the list (it is removed instead).
			.where(and(eq(wish.id, id), eq(wish.boughtBy, userId), eq(wish.direct, false)))
			.returning({ id: wish.id })
	);
	if (done) changed(k.familyId);
	return Boolean(done);
}

/** Wishes said to the AI, at most: what is wanted first, the newest. */
const SAID_WISHES = 80;

/**
 * The wishes as Preguntar is told of them (#586): as the one asking may see them, so their own
 * «Lo regalo yo» stays hidden from them too. `person`, by name; `shop`, by its name.
 */
export async function describeWishes(
	k: Kitchen,
	userId: string,
	filter: { person?: string | null; shop?: string | null } = {}
) {
	const { people, wishes } = await listWishes(k, userId, false);
	const same = (a: string, b: string) =>
		a.localeCompare(b, 'es', { sensitivity: 'base' }) === 0 ||
		a.toLowerCase().includes(b.toLowerCase());
	const asked = filter.person?.trim();
	const who = asked
		? people.filter((p) => same(p.name, asked) || (p.me && /^(yo|m[ií])$/i.test(asked)))
		: people;
	if (asked && !who.length)
		return `No hay nadie llamado «${asked}» en la familia. Personas: ${people.map((p) => p.name).join(', ')}.`;
	const ids = new Set(who.map((p) => p.id));
	const shop = filter.shop?.trim();
	const found = wishes.filter((w) => ids.has(w.personId) && (!shop || same(w.shop, shop)));
	if (!found.length) return 'No hay ningún deseo así en la lista.';
	const nameOf = new Map(people.map((p) => [p.id, p.me ? `${p.name} (quien pregunta)` : p.name]));
	const order = (w: WishView) => WISH_PRIORITIES.indexOf(w.priority);
	const group = (w: WishView) =>
		!w.bought ? 0 : !w.bought.received && (w.bought.tracking || w.bought.expected) ? 1 : 2;
	return (
		found
			// Not bought first; of the bought, what is on its way (cut to SAID_WISHES, it stays in).
			.sort((a, b) => group(a) - group(b) || order(a) - order(b))
			.slice(0, SAID_WISHES)
			.map((w) => {
				const seen = seenOn(w.priceAt);
				const price = costText(w);
				const priced = price ? `, ${price}${seen ? ` visto ${seen}` : ''}` : ', sin precio';
				const gift = w.gift
					? w.gift.mine
						? '; lo regala quien pregunta'
						: `; lo regala ${w.gift.name}`
					: '';
				const when = w.bought ? '' : `; para: «${WISH_PRIORITY_LABELS[w.priority]}»`;
				const b = w.bought;
				// Its way (Deseos → «En camino»): with a tracking or a day, until it has come.
				const coming = !b
					? ''
					: b.received
						? `, ya llegó el ${b.received}`
						: b.tracking || b.expected
							? `, en camino${b.expected ? `, llega el ${b.expected}` : ''}${b.tracking ? `, seguimiento de ${b.tracking.carrier}` : ''}${b.origin ? `, enviado desde ${countryName(b.origin)}` : ''}`
							: ', sin seguimiento ni fecha de entrega apuntados';
				const bought = b
					? `; ${w.direct ? 'compra que no estaba en la lista, ' : ''}comprado el ${b.on} por ${b.mine ? 'quien pregunta' : b.name}${coming}`
					: '';
				// Which game it is in Steam (two «Resident Evil 4»: by their number, #711).
				const app = steamApp(w.url);
				const steam = app ? `; Steam app ${app}` : '';
				return `${nameOf.get(w.personId)}: «${w.title}» (${w.shop}${priced})${w.note ? `, nota: ${w.note}` : ''}${steam}${when}${gift}${bought}`;
			})
			.join('\n')
	);
}

/** The name of a person of the family, for what Preguntar is told is open. */
export async function wishPersonName(k: Kitchen, userId: string, personId: string) {
	const { people } = await listWishes(k, userId, false);
	return people.find((p) => p.id === personId)?.name ?? null;
}

export const PROPOSE_WISH: Tool = {
	type: 'function',
	function: {
		name: 'propose_wish',
		description:
			'Enseña una tarjeta para añadir a la lista de deseos (Deseos) un producto del que la persona ha pegado el enlace en el chat; Seilide lee la página y la persona lo añade con un toque. Solo con un enlace que ella haya dado, nunca uno inventado. Para su lista o la de un peque; en la de otro adulto no se puede.',
		parameters: {
			type: 'object',
			properties: {
				url: { type: 'string', description: 'El enlace del producto, tal cual lo pegó.' },
				person: {
					type: 'string',
					description: 'Para quién, por su nombre. Vacío, para quien pregunta.'
				}
			},
			required: ['url'],
			additionalProperties: false
		}
	}
};

/** `propose_wish`: the product read, for a list the one asking writes in; what is wrong, in words. */
export async function proposeWish(
	k: Kitchen,
	userId: string,
	args: Record<string, unknown>
): Promise<{ result: string; card?: WishCard }> {
	const link = linkOf(args.url);
	if (!link) return { result: 'Eso no es un enlace: pídele que lo pegue.' };
	const { people } = await listWishes(k, userId, false);
	const writable = people.filter((p) => p.writes);
	const asked = typeof args.person === 'string' ? args.person.trim() : '';
	const person = asked
		? (writable.find((p) => p.name.localeCompare(asked, 'es', { sensitivity: 'base' }) === 0) ??
			writable.find((p) => p.name.toLowerCase().includes(asked.toLowerCase())))
		: writable.find((p) => p.me);
	if (!person)
		return {
			result: asked
				? `En la lista de «${asked}» no puede añadir. Puede en la de: ${writable.map((p) => p.name).join(', ')}.`
				: 'No tiene lista de deseos todavía.'
		};
	const product = await readProduct(link, null);
	const price = costText(product);
	return {
		result: `Tarjeta enseñada: «${product.title}» (${product.shop}${price ? `, ${price}` : ', sin precio'}) para la lista de ${person.me ? 'quien pregunta' : person.name}. La persona la añade con un toque; no digas que está añadido.`,
		card: {
			kind: 'deseo',
			...product,
			personId: person.id,
			personName: person.name,
			added: null,
			already: null
		}
	};
}

/** What the AI is told of a wish card later. */
export const wishLine = (c: WishCard) =>
	`[Tarjeta de deseo: «${c.title}» (${c.shop}) para la lista de ${c.personName}: ${c.added ? 'añadido' : c.already ? 'ya estaba en la lista' : 'sin añadir'}]`;

/** «Añadir» on a wish card: into that list, once; the card as it is then, or why not. */
export async function addWishFromCard(
	k: Kitchen,
	userId: string,
	card: WishCard
): Promise<{ card: WishCard } | { problem: string }> {
	if (card.added || card.already) return { card };
	const done = await addWish(
		k,
		userId,
		false,
		Number(card.personId),
		{
			url: card.url,
			productKey: card.productKey,
			shop: card.shop,
			title: card.title,
			imageUrl: card.imageUrl,
			priceCents: card.priceCents,
			currency: card.currency,
			shippingCents: card.shippingCents ?? null
		},
		null
	);
	if ('refused' in done) return { problem: 'En esa lista no puedes añadir' };
	return {
		card: {
			...card,
			added: 'added' in done ? done.added : null,
			already: 'already' in done ? done.already : null,
			change: 'already' in done ? done.change : null
		}
	};
}

/**
 * What the computer's bookmark read in the person's own browser (lib/wishes.ts bookmarklet):
 * `url`, `titulo`, `precio`, `envio` and `foto`, checked. Null without a link and a name: then the page is
 * read here, as for a link shared from a phone.
 */
export function productFromBrowser(get: (name: string) => string | null): Product | null {
	const link = linkOf(get('url'));
	const title = tidyTitle((get('titulo') ?? '').replace(/\s+/g, ' ').trim());
	if (!link || !title || onlySiteName(title, link)) return null;
	const kept = cleanLink(link);
	const price = priceFromText(get('precio'));
	const shipping = shippingFromText(get('envio'));
	// A book outside Amazon (whose ASIN already is its ISBN-10), by its ISBN (#756): found bought
	// in any shop.
	const isbn = knownShop(link) === 'Amazon' ? null : isbnOf(get('isbn'));
	return {
		url: kept.url,
		productKey: isbn ? `isbn:${isbn}` : kept.key,
		shop: shopOf(link),
		title,
		imageUrl: imageOf(get('foto'), link),
		priceCents: price?.cents ?? null,
		currency: price?.currency ?? null,
		// Of another currency than its price's: not added to it.
		shippingCents:
			shipping && (!shipping.currency || sameCurrency(shipping.currency, price?.currency ?? null))
				? shipping.cents
				: null,
		priceSource: 'marcador'
	};
}
