import { euros } from 'comun/expenses.ts';

/**
 * The price by litre or kilo of receipt lines (Gastos → Búsqueda), to compare shops: each product's
 * measure (product_measure), read once by the AI from its text or written by hand.
 */

/** A product's measure: sold by weight (its quantity is kg), or units of a size. */
export interface Measure {
	byWeight: boolean;
	/** How many come in one bought: 6 in a pack of six cans, else 1. */
	units: number;
	/** What one of them measures, in `unit`; null, not known. */
	size: number | null;
	unit: 'ml' | 'g' | null;
	/** What it is, generic («cerveza», «arroz»): the shops compared for each; null, not known. */
	kind: string | null;
}

/** At most, a kind's length. */
export const KIND_MAX = 40;

/** A kind as kept: lowercase, its spaces one, at most KIND_MAX; empty, null. */
export const cleanKind = (value: unknown) =>
	typeof value === 'string'
		? value.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, KIND_MAX) || null
		: null;

export type Base = 'l' | 'kg';

/** A line's price by litre or kilo, in cents: null without a measure to work it out. */
export function pricePer(
	line: { quantity: number | null; amount: number },
	m: Measure | null | undefined
): { cents: number; base: Base } | null {
	if (!m || line.amount <= 0) return null;
	if (m.byWeight)
		return line.quantity && line.quantity > 0
			? { cents: line.amount / line.quantity, base: 'kg' }
			: null;
	if (!m.size || m.size <= 0 || !m.unit) return null;
	const litres = ((line.quantity ?? 1) * m.units * m.size) / 1000;
	return litres > 0 ? { cents: line.amount / litres, base: m.unit === 'ml' ? 'l' : 'kg' } : null;
}

/** «1,82 €/l». */
export const perText = (p: { cents: number; base: Base }) =>
	`${euros(Math.round(p.cents))}/${p.base}`;

const number = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 2 });

/** «6 × 330 ml», «1 kg», «al peso»; null, without a measure. */
export function measureText(m: Measure): string | null {
	if (m.byWeight) return 'al peso';
	if (!m.size || !m.unit) return null;
	const size =
		m.size >= 1000
			? `${number(m.size / 1000)} ${m.unit === 'ml' ? 'l' : 'kg'}`
			: `${number(m.size)} ${m.unit}`;
	return m.units > 1 ? `${m.units} × ${size}` : size;
}

/** A line with its price by litre or kilo, what it is, where it was bought and when. */
export interface PricedLine {
	kind: string;
	store: string;
	date: string;
	amount: number;
	cents: number;
	base: Base;
}

export interface StorePrice {
	kind: string;
	store: string;
	base: Base;
	/** How many lines. */
	count: number;
	cheapest: number;
	/** All it cost over all it measured: a big pack weighs more than a can. */
	average: number;
	/** The newest's. */
	last: number;
	lastDate: string;
}

/** By shop, for each kind (and litre or kilo apart), the cheapest on average first. */
export function storePrices(lines: PricedLine[]): StorePrice[] {
	const groups = new Map<string, PricedLine[]>();
	for (const l of lines) {
		const key = `${l.kind}\u0000${l.base}\u0000${l.store}`;
		groups.set(key, [...(groups.get(key) ?? []), l]);
	}
	return [...groups.values()]
		.map((group) => {
			const newest = group.reduce((a, b) => (b.date > a.date ? b : a));
			const amount = group.reduce((sum, l) => sum + l.amount, 0);
			const measured = group.reduce((sum, l) => sum + l.amount / l.cents, 0);
			return {
				kind: newest.kind,
				store: newest.store,
				base: newest.base,
				count: group.length,
				cheapest: Math.min(...group.map((l) => l.cents)),
				average: amount / measured,
				last: newest.cents,
				lastDate: newest.date
			};
		})
		.sort((a, b) => a.average - b.average);
}

/** The kinds with their shops, those bought most first; each by litre or kilo apart. */
export function kindPrices(lines: PricedLine[]) {
	const count = new Map<string, number>();
	for (const l of lines) count.set(l.kind, (count.get(l.kind) ?? 0) + 1);
	const rows = storePrices(lines);
	return [...count]
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.flatMap(([kind]) =>
			(['l', 'kg'] as const)
				.map((base) => ({
					kind,
					base,
					shops: rows.filter((r) => r.kind === kind && r.base === base)
				}))
				.filter((g) => g.shops.length)
		);
}
