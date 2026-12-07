import {
	boolean,
	date,
	foreignKey,
	index,
	integer,
	pgTable,
	serial,
	text,
	timestamp,
	unique
} from 'drizzle-orm/pg-core';
import { familyPerson } from './agenda.schema.ts';
import { user } from './auth.schema.ts';
import { expense } from './expenses.schema.ts';
import { family, familyRows } from './family.schema.ts';

/**
 * Lista de deseos (#586): what each person of the family would like, from any shop, shared from
 * the phone or pasted. Seen by the whole family; who will give it (`giftBy`), by everyone but the
 * person it is for.
 */
export const wish = pgTable(
	'wish',
	{
		id: serial('id').primaryKey(),
		familyId: text('family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		/** Whose wish: a person of the family, with an account or not (a child). */
		personId: integer('person_id').notNull(),
		/** The product's page, as it ended after its redirects (a short link, followed). */
		url: text('url').notNull(),
		/** Its shop, by the address: «Amazon», «IKEA», «tienda.com». */
		shop: text('shop').notNull(),
		title: text('title').notNull(),
		/** The shop's own picture, shown from there. */
		imageUrl: text('image_url'),
		/**
		 * The same for one product however it was shared (lib/wishes.ts cleanLink): `amazon:<ASIN>`,
		 * or its address without tracking. Null, kept before it.
		 */
		productKey: text('product_key'),
		/** As the page said it, in cents of `currency`; null, not said. */
		priceCents: integer('price_cents'),
		currency: text('currency'),
		/**
		 * Who said it: the page read by the server, the computer's bookmark (what was chosen of a
		 * product made to measure), or written by hand. One is not replaced by an earlier one here.
		 */
		priceSource: text('price_source', { enum: ['servidor', 'marcador', 'mano'] })
			.notNull()
			.default('servidor'),
		/** When that price was seen: it changes, and is not watched. */
		priceAt: timestamp('price_at'),
		/**
		 * What sending it costs, in cents of `currency`: 0, free; null, not known. Only a guide: for
		 * this product alone. Apart from the price, so that one going down is not the other.
		 */
		shippingCents: integer('shipping_cents'),
		/** Who said it, as `priceSource`. */
		shippingSource: text('shipping_source', { enum: ['servidor', 'marcador', 'mano'] })
			.notNull()
			.default('servidor'),
		/**
		 * «IVA y otros»: what the shop adds at the end (taxes, customs), in cents of `currency`, always
		 * written by hand. For that price and shipping: gone if they change by adding it again.
		 */
		extraCents: integer('extra_cents'),
		/** A size, a colour: what the shop's page does not say. */
		note: text('note'),
		/** For when: «Lo primero», «Pronto» or «Más adelante» (lib/wishes.ts). */
		priority: text('priority', { enum: ['primero', 'pronto', 'mas_adelante'] })
			.notNull()
			.default('pronto'),
		/** Who added it; gone, the wish stays. */
		addedBy: text('added_by').references(() => user.id, { onDelete: 'set null' }),
		/** «Lo regalo yo»: who will give it, hidden from the person it is for. */
		giftBy: text('gift_by').references(() => user.id, { onDelete: 'set null' }),
		/**
		 * «Comprado»: the day, by whom, and what it is in Dinero, if put in. Bought by another, the
		 * person it is for still sees it as not bought, as a gift.
		 */
		boughtOn: date('bought_on'),
		boughtBy: text('bought_by').references(() => user.id, { onDelete: 'set null' }),
		expenseId: integer('expense_id').references(() => expense.id, { onDelete: 'set null' }),
		/**
		 * Bought, where its way is followed (lib/tracking.ts): the carrier's page, pasted from the
		 * shop's e-mail or brought by the bookmark. Seen by whoever sees it bought.
		 */
		trackingUrl: text('tracking_url'),
		/**
		 * Where it was sent from (an ISO code, «DE»): by a postal number's last letters, or read by the
		 * AI from the carrier's page. A wait, or customs.
		 */
		originCountry: text('origin_country'),
		/** When the shop says it comes, written by hand: sometimes all there is, with no tracking. */
		expectedOn: date('expected_on'),
		/** «Ha llegado»: the day; then no longer «En camino». */
		receivedOn: date('received_on'),
		/**
		 * «Otra compra»: bought without being wished first, only to follow its tracking. Once it has
		 * come, out of the bought ones, but for a search.
		 */
		direct: boolean('direct').notNull().default(false),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(t) => [
		index('wish_person_idx').on(t.familyId, t.personId, t.productKey),
		unique('wish_family_id').on(t.familyId, t.id),
		foreignKey({
			name: 'wish_person_fk',
			columns: [t.familyId, t.personId],
			foreignColumns: [familyPerson.familyId, familyPerson.id]
		}).onDelete('cascade'),
		familyRows('wish_own', t.familyId)
	]
).enableRLS();
