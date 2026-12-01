import { expect, test } from 'bun:test';
import { measuresFromAnswer, measuresPrompt, type ProductToMeasure } from './measures-parse.ts';

const products: ProductToMeasure[] = [
	{ key: 'cerveza pack 6x33', text: 'CERVEZA PACK 6X33', examples: [{ quantity: 1, amount: 399 }] },
	{ key: 'platanos', text: 'PLATANOS', examples: [{ quantity: 0.85, amount: 170 }] },
	{ key: 'cerveza lata', text: 'CERVEZA LATA', examples: [{ quantity: null, amount: 65 }] }
];

test('the prompt lists each product with its lines', () => {
	const prompt = measuresPrompt(products);
	expect(prompt).toContain('1. CERVEZA PACK 6X33 — 1 por 3,99 €');
	expect(prompt).toContain('2. PLATANOS — 0,85 por 1,70 €');
	expect(prompt).toContain('3. CERVEZA LATA — sin cantidad por 0,65 €');
});

test('the answer, kept within reason', () => {
	const found = measuresFromAnswer(products, {
		products: [
			{ n: 1, byWeight: false, units: 6, size: 330, unit: 'ml', kind: ' Cerveza ' },
			{ n: 2, byWeight: true, units: 3, size: 900, unit: 'g', kind: 'plátano' },
			{ n: 3, byWeight: false, units: 1, size: 0, unit: 'ml', kind: '' },
			{ n: 9, byWeight: false, units: 1, size: 1, unit: 'ml' }
		]
	});
	expect(found.get('cerveza pack 6x33')).toEqual({
		byWeight: false,
		units: 6,
		size: 330,
		unit: 'ml',
		kind: 'cerveza'
	});
	// By weight: neither units nor size.
	expect(found.get('platanos')).toEqual({
		byWeight: true,
		units: 1,
		size: null,
		unit: null,
		kind: 'plátano'
	});
	// The text does not say: no size; no kind said, the product itself.
	expect(found.get('cerveza lata')).toEqual({
		byWeight: false,
		units: 1,
		size: null,
		unit: null,
		kind: 'cerveza lata'
	});
	expect(found.size).toBe(3);
});

test('nonsense, nothing', () => {
	expect(measuresFromAnswer(products, null).size).toBe(0);
	expect(
		measuresFromAnswer(products, {
			products: [{ n: 1, byWeight: 'no', units: 6, size: 330, unit: 'ml' }]
		}).size
	).toBe(0);
	expect(
		measuresFromAnswer(products, {
			products: [{ n: 1, byWeight: false, units: 5000, size: 999_999, unit: 'l' }]
		}).get('cerveza pack 6x33')
	).toEqual({ byWeight: false, units: 1, size: null, unit: null, kind: 'cerveza pack 6x33' });
});
