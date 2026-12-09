/**
 * Amazon's «Mis pedidos», as «📥 A Seilide» brings it (#756): what each order says, read here into
 * days. The bookmark reads only the orders' boxes (never «Enviar a») and sends them after the `#`,
 * which browsers do not send, with the browser's day for «hoy» and «mañana».
 */
import { addDays } from 'comun/agenda.ts';
import { isDay, parseEuros } from 'comun/expenses.ts';
import { carrierOf, MAX_TRACKING, trackingFrom } from '#lib/tracking.ts';

/** Orders read at once, at most: the page shows 10. */
export const MAX_ORDERS = 50;
const MAX_SHIPMENTS = 10;
const MAX_PRODUCTS = 30;
const MAX_TEXT = 300;

/** One shipment as the bookmark sends it: its status, its second line, products and tracking. */
interface SentShipment {
	e: string;
	e2: string;
	p: { a: string; t: string }[];
	tr: string;
}
/** One order as sent: its number, the day it was placed and its total, as the page says them. */
interface SentOrder {
	n: string;
	d: string;
	t: string;
	s: SentShipment[];
}

/** What the bookmark sent, well formed and cut to size; null if it is not that. */
export function readSent(
	json: string | null | undefined
): { today: string; host: string; orders: SentOrder[] } | null {
	let sent: unknown;
	try {
		sent = JSON.parse(json ?? '');
	} catch {
		return null;
	}
	if (!sent || typeof sent !== 'object') return null;
	const { hoy, w, o } = sent as Record<string, unknown>;
	if (!isDay(hoy) || !Array.isArray(o)) return null;
	// The shop's own site, for its products' pages: amazon.es unless another Amazon is said.
	const host =
		typeof w === 'string' && /^(www\.)?amazon\.[a-z]{2,3}(\.[a-z]{2})?$/.test(w.toLowerCase())
			? w.toLowerCase()
			: 'www.amazon.es';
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
		d: str(x.d, 60),
		t: str(x.t, 40),
		s: list(x.s, MAX_SHIPMENTS, (s) => ({
			e: str(s.e),
			e2: str(s.e2),
			p: list(s.p, MAX_PRODUCTS, (p) => {
				const a = str(p.a, 10).toUpperCase();
				return /^[A-Z0-9]{10}$/.test(a) ? { a, t: str(p.t) } : null;
			}),
			tr: str(s.tr, MAX_TRACKING)
		}))
	}));
	return { today: hoy, host, orders };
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

/** The day an order was placed, as its header says it: «9 de diciembre de 2026». */
export const placedOn = (text: string, today: string) => daysIn(text, today, 'past')[0] ?? null;

/**
 * What a shipment's status says: come (`received`, its day) or coming (`expected`: of «entre el 21
 * y el 23», the later). Null if it says neither in a way known: it is then left as it is.
 */
export function deliveryOf(status: string, today: string) {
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

export interface OrderProduct {
	asin: string;
	title: string;
}
export interface Shipment {
	/** Its status as Amazon says it: «Llega mañana». */
	said: string;
	/** Its second line: «Despacho de aduana completado». */
	note: string;
	delivery: { expected: string | null; received: string | null } | null;
	/** Amazon's «Seguimiento del envío» page; null, none. */
	tracking: string | null;
	products: OrderProduct[];
}
export interface Order {
	number: string;
	day: string | null;
	totalCents: number | null;
	shipments: Shipment[];
}

/** The orders sent, read: their days from the day it was read on (the browser's, near the server's). */
export function readOrders(
	sent: { today: string; orders: SentOrder[] },
	serverToday: string
): Order[] {
	// The browser's day says «hoy»; one far from the server's is not trusted.
	const today =
		sent.today >= addDays(serverToday, -1) && sent.today <= addDays(serverToday, 1)
			? sent.today
			: serverToday;
	return sent.orders
		.map((o) => {
			const total = parseEuros(o.t.replace(/[^\d.,-]/g, ''));
			return {
				number: /^\d{3}-\d{7}-\d{7}$/.test(o.n) ? o.n : '',
				day: placedOn(o.d, today),
				totalCents: total !== null && total > 0 ? total : null,
				shipments: o.s
					.map((s) => {
						const url = trackingFrom(s.tr);
						return {
							said: s.e,
							note: s.e2,
							delivery: deliveryOf(s.e, today),
							tracking: url && carrierOf(url) === 'Amazon' ? url : null,
							products: s.p.map((p) => ({ asin: p.a, title: p.t || p.a }))
						};
					})
					.filter((s) => s.products.length)
			};
		})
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

/**
 * What one product of an order may do: mark its wish as bought (`comprar`; of several people's, the
 * first chosen), bring a bought one up to date (`actualizar`), nothing to do (`al-dia`), or, not
 * a wish and not come yet, be followed as «Otra compra» (`otra`).
 */
export type Proposal =
	| { kind: 'comprar'; key: string; wish: ProposedWish; chosen: boolean }
	| { kind: 'actualizar'; key: string; wish: ProposedWish; was: Delivered }
	| { kind: 'al-dia'; wish: ProposedWish }
	| { kind: 'otra'; key: string };

export interface Delivered {
	expected: string | null;
	received: string | null;
	tracking: string | null;
}

export interface ProposedProduct extends OrderProduct {
	proposals: Proposal[];
}
export interface ProposedShipment extends Omit<Shipment, 'products'> {
	products: ProposedProduct[];
}
export interface ProposedOrder extends Omit<Order, 'shipments'> {
	shipments: ProposedShipment[];
}

/** What was chosen, by kind: «comprar:<order>:<asin>:<wish>», «actualizar:<order>:<asin>», «otra:<order>:<asin>». */
export const choiceOf = (p: Proposal) =>
	p.kind === 'comprar'
		? `comprar:${p.key}:${p.wish.id}`
		: p.kind === 'al-dia'
			? null
			: `${p.kind}:${p.key}`;
