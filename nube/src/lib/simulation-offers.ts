/**
 * Energía → Simulación's offers (#669): up to four, A to D, each under its prefix in the address
 * (`a_precio`, `c_pp1`…); A and B are the two there were, so old links and saved ones still hold.
 * An offer added from «📥 A Seilide» goes to the first one free; with the four in use, it waits
 * under `n_` until one is taken off, and goes in its place. Pure: the page, the bookmark's action
 * and Preguntar use it.
 */

export const SLOTS = ['a_', 'b_', 'c_', 'd_'] as const;
export type Slot = (typeof SLOTS)[number];
/** An offer waiting for a free one. */
export const WAITING = 'n_';

/** «Oferta C». */
export const slotName = (slot: string) => `Oferta ${slot[0]!.toUpperCase()}`;

/** Typed in by the family or the AI: not filled in by the page (its kind, unit, power's prices). */
export const TYPED = [
	'nombre',
	'precio',
	'p1',
	'p2',
	'p3',
	'kw1',
	'kw2',
	'cuota',
	'promo',
	'meses'
];

/** Whether `prefix` has an offer begun in `q`. */
export const inUse = (q: URLSearchParams, prefix: string) =>
	TYPED.some((k) => (q.get(`${prefix}${k}`) ?? '').trim() !== '');

const withoutPrefix = (q: URLSearchParams, prefix: string) => {
	for (const key of [...q.keys()]) if (key.startsWith(prefix)) q.delete(key);
};

/** `fields` (without prefix) under `prefix` in `q`, instead of what it had. */
function put(q: URLSearchParams, prefix: string, fields: Iterable<[string, string]>) {
	withoutPrefix(q, prefix);
	for (const [k, v] of fields) if (v !== '') q.set(`${prefix}${k}`, v);
}

/** The fields under `prefix`, without it. */
const fieldsOf = (q: URLSearchParams, prefix: string): [string, string][] =>
	[...q.entries()]
		.filter(([k]) => k.startsWith(prefix))
		.map(([k, v]) => [k.slice(prefix.length), v]);

/**
 * An offer (its fields without prefix: `nombre`, `precio`…) added to the simulation `query`: in
 * the first free one; with the four in use, waiting (`full`). `slot`, where it went.
 */
export function addOffer(
	query: string,
	fields: Record<string, string>
): { query: string; slot: Slot | null } {
	const q = new URLSearchParams(query);
	const free = SLOTS.find((s) => !inUse(q, s)) ?? null;
	put(q, free ?? WAITING, Object.entries(fields));
	return { query: q.toString(), slot: free };
}

/** `prefix`'s offer taken off; the one waiting, if any, in its place. */
export function removeOffer(query: string, prefix: string): string {
	const q = new URLSearchParams(query);
	const waiting = fieldsOf(q, WAITING);
	withoutPrefix(q, WAITING);
	put(q, prefix, waiting);
	return q.toString();
}

/** The name of the offer waiting, if one is. */
export function waitingName(q: URLSearchParams): string | null {
	if (!inUse(q, WAITING)) return null;
	return (q.get(`${WAITING}nombre`) ?? '').trim() || 'la oferta nueva';
}
