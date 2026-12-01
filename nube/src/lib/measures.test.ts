import { expect, test } from 'bun:test';
import {
	cleanKind,
	kindPrices,
	measureText,
	perText,
	pricePer,
	storePrices,
	type Measure
} from './measures.ts';

const can: Measure = { byWeight: false, units: 1, size: 330, unit: 'ml', kind: 'cerveza' };
const pack: Measure = { byWeight: false, units: 6, size: 330, unit: 'ml', kind: 'cerveza' };

test('price by litre: quantity × units × size', () => {
	// 2 packs of 6 × 33 cl for 7,20 €: 3,96 l.
	const p = pricePer({ quantity: 2, amount: 720 }, pack)!;
	expect(p.base).toBe('l');
	expect(perText(p)).toBe('1,82 €/l');
	// No quantity said: one.
	expect(perText(pricePer({ quantity: null, amount: 66 }, can)!)).toBe('2,00 €/l');
});

test('by kilo: grams, or sold by weight', () => {
	expect(perText(pricePer({ quantity: 1, amount: 250 }, { ...can, size: 500, unit: 'g' })!)).toBe(
		'5,00 €/kg'
	);
	const weighed: Measure = { byWeight: true, units: 1, size: null, unit: null, kind: null };
	expect(perText(pricePer({ quantity: 0.5, amount: 120 }, weighed)!)).toBe('2,40 €/kg');
	expect(pricePer({ quantity: null, amount: 120 }, weighed)).toBeNull();
});

test('without a measure, or a discount, no price', () => {
	expect(pricePer({ quantity: 1, amount: 100 }, null)).toBeNull();
	expect(pricePer({ quantity: 1, amount: 100 }, { ...can, size: null, unit: null })).toBeNull();
	expect(pricePer({ quantity: 1, amount: -50 }, can)).toBeNull();
});

test('measure as written', () => {
	expect(measureText(pack)).toBe('6 × 330 ml');
	expect(measureText({ ...can, size: 1500 })).toBe('1,5 l');
	expect(measureText({ ...can, size: 1000, unit: 'g' })).toBe('1 kg');
	expect(measureText({ byWeight: true, units: 1, size: null, unit: null, kind: null })).toBe(
		'al peso'
	);
	expect(measureText({ ...can, size: null, unit: null })).toBeNull();
});

test('by shop: the average weighs what each bought measures, the cheapest first', () => {
	const rows = storePrices([
		// Mercadona: a can at 2 €/l (0,33 l) and a pack at 1 €/l (1,98 l).
		{ kind: 'cerveza', store: 'Mercadona', date: '2026-10-01', amount: 66, cents: 200, base: 'l' },
		{ kind: 'cerveza', store: 'Mercadona', date: '2026-11-01', amount: 198, cents: 100, base: 'l' },
		{ kind: 'cerveza', store: 'Lidl', date: '2026-10-15', amount: 150, cents: 150, base: 'l' },
		{ kind: 'cerveza', store: 'Lidl', date: '2026-10-15', amount: 300, cents: 600, base: 'kg' }
	]);
	expect(rows.map((r) => [r.store, r.base, Math.round(r.average)])).toEqual([
		['Mercadona', 'l', 114],
		['Lidl', 'l', 150],
		['Lidl', 'kg', 600]
	]);
	expect(rows[0]).toMatchObject({ count: 2, cheapest: 100, last: 100, lastDate: '2026-11-01' });
});

test('each kind compared apart: water is not beer', () => {
	const groups = kindPrices([
		{ kind: 'cerveza', store: 'Lidl', date: '2026-11-01', amount: 198, cents: 99, base: 'l' },
		{ kind: 'cerveza', store: 'Mercadona', date: '2026-11-02', amount: 399, cents: 202, base: 'l' },
		{ kind: 'agua', store: 'Mercadona', date: '2026-11-02', amount: 150, cents: 25, base: 'l' },
		{ kind: 'arroz', store: 'Lidl', date: '2026-11-01', amount: 110, cents: 110, base: 'kg' }
	]);
	// The kind bought most first; each its shops, the cheapest first.
	expect(groups.map((g) => [g.kind, g.base, g.shops.map((r) => r.store)])).toEqual([
		['cerveza', 'l', ['Lidl', 'Mercadona']],
		['agua', 'l', ['Mercadona']],
		['arroz', 'kg', ['Lidl']]
	]);
	expect(Math.round(groups[1]!.shops[0]!.average)).toBe(25);
});

test('a kind as kept', () => {
	expect(cleanKind('  Cerveza   SIN alcohol ')).toBe('cerveza sin alcohol');
	expect(cleanKind('')).toBeNull();
	expect(cleanKind(7)).toBeNull();
	expect(cleanKind('x'.repeat(60))).toHaveLength(40);
});
