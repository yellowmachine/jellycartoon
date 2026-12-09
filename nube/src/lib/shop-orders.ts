/**
 * A shop's orders page, as «📥 A Seilide» brings it (#756): Amazon's «Mis pedidos» and IberLibro's,
 * each read by the bookmark in its own way; any other, read by the AI from the page's text when asked.
 * All arrive in one shape and are read here into days, products and prices. The bookmark reads only
 * the orders' boxes (never the address they are sent to) and sends them after the `#`, which
 * browsers do not send, with the browser's day for «hoy» and «mañana».
 */
import { addDays } from 'comun/agenda.ts';
import { isDay, parseEuros } from 'comun/expenses.ts';
import { carrierOf, MAX_TRACKING, trackingFrom } from '#lib/tracking.ts';
import { shopOf } from '#lib/wishes.ts';

/** Orders read at once, at most: a page shows 10 or 20. */
export const MAX_ORDERS = 50;
const MAX_SHIPMENTS = 10;
const MAX_PRODUCTS = 30;
const MAX_TEXT = 300;
/** A delivery only estimated (IberLibro's, which never says «entregado»): come this long after. */
const ESTIMATE_COME_DAYS = 7;

/** Who read the page: the bookmark on Amazon or IberLibro, or the AI on any other. */
export type OrdersReader = 'amazon' | 'iberlibro' | 'ia';

/** One product as sent: Amazon's ASIN or an ISBN, its name, its price and its own status. */
interface SentProduct {
	a: string;
	i: string;
	t: string;
	pr: string;
	e: string;
}
/**
 * One shipment as sent: its status and second line, the estimated delivery as said (IberLibro),
 * the days already read (the AI: `ex` expected, `re` come), products and tracking.
 */
interface SentShipment {
	e: string;
	e2: string;
	f: string;
	ex: string;
	re: string;
	p: SentProduct[];
	tr: string;
}
/** One order as sent: its number, the day it was placed and its total, as the page says them. */
interface SentOrder {
	n: string;
	d: string;
	t: string;
	s: SentShipment[];
}
export interface Sent {
	today: string;
	reader: OrdersReader;
	host: string;
	orders: SentOrder[];
}

const READERS: Record<OrdersReader, { hosts: RegExp; fallback: string | null }> = {
	amazon: { hosts: /^(www\.)?amazon\.[a-z]{2,3}(\.[a-z]{2})?$/, fallback: 'www.amazon.es' },
	iberlibro: {
		hosts: /^(www\.)?(iberlibro\.com|abebooks\.[a-z]{2,3}(\.[a-z]{2})?|zvab\.com)$/,
		fallback: 'www.iberlibro.com'
	},
	ia: { hosts: /^([a-z0-9-]+\.)+[a-z]{2,}$/, fallback: null }
};

/** What the bookmark (or the AI) sent, well formed and cut to size; null if it is not that. */
export function readSent(json: string | null | undefined): Sent | null {
	let sent: unknown;
	try {
		sent = JSON.parse(json ?? '');
	} catch {
		return null;
	}
	if (!sent || typeof sent !== 'object') return null;
	const { hoy, w, k, o } = sent as Record<string, unknown>;
	if (!isDay(hoy) || !Array.isArray(o)) return null;
	// Amazon's, as the first bookmark sent it without saying.
	const reader: OrdersReader = k === 'iberlibro' || k === 'ia' ? k : 'amazon';
	const { hosts, fallback } = READERS[reader];
	// The shop's own site, for its name and its products' pages.
	const said = typeof w === 'string' ? w.toLowerCase() : '';
	const host = hosts.test(said) ? said : fallback;
	if (!host) return null;
	const str = (v: unknown, max = MAX_TEXT) =>
		typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
	const list = <T>(v: unknown, max: number, each: (x: Record<string, unknown>) => T | null) =>
		(Array.isArray(v) ? v : [])
			.slice(0, max)
			.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object')
			.map(each)
			.filter((x): x is T => x !== null);
	const orders = list(o, MAX_ORDERS, (x) => ({
		n: str(x.n, 40),
		d: str(x.d, 200),
		t: str(x.t, 40),
		s: list(x.s, MAX_SHIPMENTS, (s) => ({
			e: str(s.e),
			e2: str(s.e2),
			f: str(s.f),
			ex: str(s.ex, 10),
			re: str(s.re, 10),
			p: list(s.p, MAX_PRODUCTS, (p) => {
				const a = str(p.a, 10).toUpperCase();
				const t = str(p.t);
				const i = str(p.i, 20);
				return /^[A-Z0-9]{10}$/.test(a) || t ? { a, i, t, pr: str(p.pr, 40), e: str(p.e) } : null;
			}),
			tr: str(s.tr, MAX_TRACKING)
		}))
	}));
	return { today: hoy, reader, host, orders };
}

/** An ISBN, as 13 digits (an ISBN-10 made one), if it is one; else null. */
export function isbnOf(text: string | null | undefined) {
	const s = (text ?? '').toUpperCase().replace(/[^0-9X]/g, '');
	if (/^97[89]\d{10}$/.test(s)) {
		const sum = [...s.slice(0, 12)].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0);
		return (10 - (sum % 10)) % 10 === Number(s[12]) ? s : null;
	}
	if (/^\d{9}[\dX]$/.test(s)) {
		const sum = [...s].reduce((t, d, i) => t + (d === 'X' ? 10 : Number(d)) * (10 - i), 0);
		if (sum % 11) return null;
		const body = `978${s.slice(0, 9)}`;
		const check = [...body].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0);
		return body + ((10 - (check % 10)) % 10);
	}
	return null;
}

/** Its ISBN-10 (an old book's, and Amazon's ASIN for a book), if it has one. */
export function isbn10Of(isbn13: string) {
	if (!/^978\d{10}$/.test(isbn13)) return null;
	const body = isbn13.slice(3, 12);
	const sum = [...body].reduce((t, d, i) => t + Number(d) * (10 - i), 0);
	const check = (11 - (sum % 11)) % 11;
	return body + (check === 10 ? 'X' : String(check));
}

/**
 * The names a product may have in the wishes (their `productKey`): Amazon's by its ASIN; a book's
 * by its ISBN too, so one wished in one shop is found bought in another.
 */
export function productKeys(p: { asin?: string | null; isbn?: string | null }) {
	const keys = new Set<string>();
	if (p.asin) keys.add(`amazon:${p.asin}`);
	const isbn = isbnOf(p.isbn) ?? (p.asin ? isbnOf(p.asin) : null);
	if (isbn) {
		keys.add(`isbn:${isbn}`);
		const ten = isbn10Of(isbn);
		if (ten) keys.add(`amazon:${ten}`);
	}
	return [...keys];
}

const MONTHS = [
	'enero',
	'febrero',
	'marzo',
	'abril',
	'mayo',
	'junio',
	'julio',
	'agosto',
	'septiembre',
	'octubre',
	'noviembre',
	'diciembre'
];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

const monthOf = (name: string) => {
	const m = name.toLowerCase().replace('setiembre', 'septiembre');
	return MONTHS.indexOf(m) + 1;
};

const dayOf = (year: number, month: number, day: number) => {
	const said = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
	return isDay(said) ? said : null;
};

/** «9 de diciembre de 2026», and the like, each one found in the text. */
const DATES = /(\d{1,2}) de ([a-záéíóú]+)(?: de (\d{4}))?/gi;

/**
 * The days a text says, in order. Without a year: the one that puts it nearest to `today` on the
 * side it must be (`past`: not after today; `future`: not long before it, as a late parcel).
 */
function daysIn(text: string, today: string, side: 'past' | 'future') {
	const year = Number(today.slice(0, 4));
	const days: string[] = [];
	for (const [, d, m, y] of text.matchAll(DATES)) {
		const month = monthOf(m!);
		if (!month) continue;
		let day = dayOf(y ? Number(y) : year, month, Number(d));
		if (day && !y) {
			if (side === 'past' && day > addDays(today, 1)) day = dayOf(year - 1, month, Number(d));
			if (day && side === 'future' && day < addDays(today, -60))
				day = dayOf(year + 1, month, Number(d));
		}
		if (day) days.push(day);
	}
	return days;
}

/** «hoy», «mañana», «ayer» or a weekday («el jueves»: the next one, today included), else null. */
function relativeDay(text: string, today: string, side: 'past' | 'future') {
	const t = text.toLowerCase();
	if (/\bhoy\b/.test(t)) return today;
	if (side === 'future' && /\bmañana\b/.test(t)) return addDays(today, 1);
	if (side === 'past' && /\bayer\b/.test(t)) return addDays(today, -1);
	if (side === 'future') {
		const at = WEEKDAYS.findIndex((w) => new RegExp(`(^|[^a-záéíóú])${w}([^a-záéíóú]|$)`).test(t));
		if (at >= 0) {
			const now = new Date(`${today}T12:00:00Z`).getUTCDay();
			return addDays(today, (at - now + 7) % 7);
		}
	}
	return null;
}

/** The day an order was placed, as its header says it («9 de diciembre de 2026») or the AI. */
export const placedOn = (text: string, today: string) =>
	isDay(text)
		? text <= addDays(today, 1)
			? text
			: null
		: (daysIn(text, today, 'past')[0] ?? null);

export interface Delivery {
	expected: string | null;
	received: string | null;
}

/**
 * What a shipment's status says: come (`received`, its day) or coming (`expected`: of «entre el 21
 * y el 23», the later). Null if it says neither in a way known: it is then left as it is.
 */
export function deliveryOf(status: string, today: string): Delivery | null {
	const t = status.trim();
	if (/^entregad[oa]s?\b/i.test(t)) {
		const day = daysIn(t, today, 'past')[0] ?? relativeDay(t, today, 'past');
		return day ? { expected: null, received: day } : null;
	}
	if (/^(llega|llegada|llegará|recíbelo|entrega prevista)/i.test(t)) {
		const day = daysIn(t, today, 'future').at(-1) ?? relativeDay(t, today, 'future');
		return day ? { expected: day, received: null } : null;
	}
	return null;
}

/**
 * An estimated delivery («El 12 de diciembre de 2026»), from a shop that never says it came: come,
 * that day, once it is a week past.
 */
export function estimatedDelivery(text: string, today: string): Delivery | null {
	const day = daysIn(text, today, 'future').at(-1);
	if (!day) return null;
	return day < addDays(today, -ESTIMATE_COME_DAYS)
		? { expected: null, received: day }
		: { expected: day, received: null };
}

/** Days the AI read: near ones only (a misread year is no day). */
function readDays(ex: string, re: string, today: string): Delivery | null {
	const near = (d: string) => isDay(d) && d >= addDays(today, -400) && d <= addDays(today, 120);
	if (near(re) && re <= today) return { expected: null, received: re };
	if (near(ex)) return { expected: ex, received: null };
	return null;
}

/** A status that says it is not coming: cancelled, refunded, sent back. */
const GONE =
	/^(cancelad|anulad|reembolsad|devuelt|devoluci[oó]n (completada|aceptada|reembolsada))/i;

export interface OrderProduct {
	title: string;
	/** Its names in the wishes (productKeys); none, found by its name only. */
	keys: string[];
	/** Its own price on the page (IberLibro's), in cents of euros; null, not said. */
	priceCents: number | null;
	/** Amazon's ASIN or the ISBN, to make its page: «https://<host>/dp/<asin>». */
	asin: string | null;
}
export interface Shipment {
	/** Its status as the shop says it: «Llega mañana», «Enviado». */
	said: string;
	/** Its second line: «Despacho de aduana completado», the estimated delivery. */
	note: string;
	delivery: Delivery | null;
	/** The shop's tracking page; null, none. */
	tracking: string | null;
	products: OrderProduct[];
}
export interface Order {
	number: string;
	day: string | null;
	totalCents: number | null;
	/** «Amazon», «IberLibro», the shop's site. */
	shop: string;
	host: string;
	shipments: Shipment[];
}

/** «EUR 5,23», «25,58 €», «5.23»: in cents, if it is a price. */
const centsOfPrice = (text: string) => {
	const said = text.replace(/[^\d.,-]/g, '');
	const cents = said ? parseEuros(said) : null;
	return cents !== null && cents > 0 ? cents : null;
};

/** The orders sent, read: their days from the day it was read on (the browser's, near the server's). */
export function readOrders(sent: Sent, serverToday: string): Order[] {
	// The browser's day says «hoy»; one far from the server's is not trusted.
	const today =
		sent.today >= addDays(serverToday, -1) && sent.today <= addDays(serverToday, 1)
			? sent.today
			: serverToday;
	const shop = shopOf(`https://${sent.host}/`);
	const numbered =
		sent.reader === 'amazon' ? /^\d{3}-\d{7}-\d{7}$/ : /^[A-Za-z0-9#][A-Za-z0-9#._/-]{0,39}$/;
	return sent.orders
		.map((o) => ({
			number: numbered.test(o.n) ? o.n : '',
			day: placedOn(o.d, today),
			totalCents: centsOfPrice(o.t),
			shop,
			host: sent.host,
			shipments: o.s
				.filter((s) => !GONE.test(s.e))
				.map((s) => {
					const url = trackingFrom(s.tr);
					const statuses = [...new Set(s.p.map((p) => p.e).filter(Boolean))];
					return {
						said: s.e || statuses.join(', '),
						// «Fecha estimada de entrega:El 12…», its line break lost: a space after the colon.
						note: s.e2 || s.f.replace(/:(?=\S)/, ': '),
						delivery:
							sent.reader === 'ia'
								? readDays(s.ex, s.re, today)
								: s.f
									? estimatedDelivery(s.f, today)
									: deliveryOf(s.e, today),
						// Only the shop's own tracking pages: what a page brings is not followed blindly.
						tracking:
							url && (sent.reader !== 'amazon' || carrierOf(url) === 'Amazon') && carrierOf(url)
								? url
								: null,
						products: s.p
							.filter((p) => !GONE.test(p.e))
							.map((p) => ({
								title: p.t || p.a,
								keys: productKeys({ asin: p.a || null, isbn: p.i || null }),
								priceCents: centsOfPrice(p.pr),
								asin: p.a || isbn10Of(isbnOf(p.i) ?? '') || null
							}))
					};
				})
				.filter((s) => s.products.length)
		}))
		.filter((o) => o.number && o.day && o.shipments.length);
}

export interface ProposedWish {
	id: number;
	title: string;
	person: string;
	me: boolean;
	priceCents: number | null;
	currency: string | null;
	shippingCents: number | null;
	extraCents: number | null;
	secret: boolean;
}

export interface Delivered {
	expected: string | null;
	received: string | null;
	tracking: string | null;
}

/**
 * What one product of an order may do: mark its wish as bought (`comprar`; of several people's, the
 * first chosen; found only by its name, `guess`, none chosen), bring a bought one up to date
 * (`actualizar`), nothing to do (`al-dia`), or, not a wish and not come yet, be followed as «Otra
 * compra» (`otra`). `key`: its order and place in it, the same each time the page is read.
 */
export type Proposal =
	| { kind: 'comprar'; key: string; wish: ProposedWish; chosen: boolean; guess: boolean }
	| { kind: 'actualizar'; key: string; wish: ProposedWish; was: Delivered }
	| { kind: 'al-dia'; wish: ProposedWish }
	| { kind: 'otra'; key: string };

export interface ProposedProduct extends OrderProduct {
	proposals: Proposal[];
}
export interface ProposedShipment extends Omit<Shipment, 'products'> {
	products: ProposedProduct[];
}
export interface ProposedOrder extends Omit<Order, 'shipments'> {
	shipments: ProposedShipment[];
}

/** What was chosen: «comprar:<key>:<wish>», «actualizar:<key>», «otra:<key>»; null, nothing to choose. */
export const choiceOf = (p: Proposal) =>
	p.kind === 'comprar'
		? `comprar:${p.key}:${p.wish.id}`
		: p.kind === 'al-dia'
			? null
			: `${p.kind}:${p.key}`;

const STOPWORDS = new Set(
	'the and for with from los las del una por con para que sus est este esta edition edicion pack'.split(
		' '
	)
);
const wordsOf = (title: string) =>
	new Set(
		title
			.toLowerCase()
			.normalize('NFD')
			.replace(/[̀-ͯ]/g, '')
			.split(/[^a-z0-9]+/)
			.filter((w) => w.length >= 3 && !STOPWORDS.has(w))
	);

/**
 * Whether two names look like the same product: most words of the shorter in the other, two at
 * least («Minds, Brains and Science (Pelican)» and «Minds, Brains and Science - Searle»).
 */
export function looksLike(a: string, b: string) {
	const [x, y] = [wordsOf(a), wordsOf(b)];
	const fewer = Math.min(x.size, y.size);
	if (fewer < 2) return false;
	let both = 0;
	for (const w of x) if (y.has(w)) both++;
	return both >= 2 && both / fewer >= 0.6;
}

/** What a page of orders in any shop looks like: words of orders, and days. */
export const looksLikeOrders = (text: string) =>
	/\b(pedidos?|mis compras|orders?|bestellungen|commandes)\b/i.test(text) &&
	(text.match(DATES) ?? []).length >= 2;

/** Labels after which a page says where an order goes: those lines are not sent to the AI. */
const ADDRESS_LABEL =
	/^(direcci[oó]n( de (env[ií]o|entrega|facturaci[oó]n))?|enviar a|entregar a|destinatario|shipping address|delivery address|billing address|ship to|deliver to)\b/i;
/** Lines of an address, at most, after its label. */
const ADDRESS_LINES = 6;

/**
 * A page's text without the addresses it shows (#756): each label («Dirección de envío:», «Enviar
 * a») and the lines after it, up to a blank one or a few; also lines that look like a postal code
 * with a town.
 */
export function withoutAddresses(text: string) {
	const out: string[] = [];
	let skip = 0;
	for (const line of text.split('\n')) {
		const t = line.trim();
		if (ADDRESS_LABEL.test(t)) {
			skip = ADDRESS_LINES;
			continue;
		}
		if (skip > 0) {
			skip = t ? skip - 1 : 0;
			if (t) continue;
		}
		// «04820 Vélez Rubio», «Vélez Rubio AL 04820»: not an order's number nor a price.
		if (
			/(^|\s)\d{5}\s+\p{L}|\p{L}\s+\d{5}$/u.test(t) &&
			!/pedido|order|\bfactura\b|n[º°.]|[€$£]|eur\b/i.test(t) &&
			t.length < 80
		)
			continue;
		out.push(line);
	}
	return out.join('\n');
}

interface AiItem {
	title?: unknown;
	isbn?: unknown;
	price?: unknown;
	status?: unknown;
	expected?: unknown;
	received?: unknown;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** The AI's answer (server/orders-analysis.ts) in the shape the bookmark sends (`k: 'ia'`), from that shop's site. */
export function sentFromAnswer(answer: unknown, host: string, today: string) {
	const orders = (answer as { orders?: unknown } | null)?.orders;
	return {
		hoy: today,
		w: host,
		k: 'ia' as const,
		o: (Array.isArray(orders) ? orders : []).slice(0, MAX_ORDERS).map((o, i) => {
			const order = (o ?? {}) as {
				number?: unknown;
				placed?: unknown;
				total?: unknown;
				items?: unknown;
			};
			const number = str(order.number).replace(/\s+/g, '');
			return {
				n: /^[A-Za-z0-9#][A-Za-z0-9#._/-]{0,39}$/.test(number) ? number : `pedido-${i + 1}`,
				d: str(order.placed),
				t: str(order.total),
				// Each product on its own: its status and days are its own.
				s: (Array.isArray(order.items) ? (order.items as AiItem[]) : []).map((it) => ({
					e: str(it?.status),
					ex: str(it?.expected),
					re: str(it?.received),
					p: [{ i: str(it?.isbn), t: str(it?.title), pr: str(it?.price), e: str(it?.status) }],
					tr: ''
				}))
			};
		})
	};
}
