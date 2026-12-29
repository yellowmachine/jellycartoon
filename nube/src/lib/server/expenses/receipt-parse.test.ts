import { expect, test } from 'bun:test';
import { draftFromAnswer, draftsFromAnswer, receiptPrompt } from './receipt-parse.ts';

const TODAY = '2026-10-25';

test("the model's answer, in cents", () => {
	expect(
		draftFromAnswer(
			{
				store: 'Mercadona',
				date: '2026-10-24',
				total: 32.19,
				category: 'Supermercado',
				lines: [
					{ text: '1 LECHE ENTERA 6X1L', quantity: 1, amount: 6.12, tag: 'Lácteos y huevos' },
					{ text: '0,612 kg PLATANO', quantity: 0.612, amount: 1.22, tag: 'Fruta y verdura' },
					{ text: 'DESCUENTO', quantity: 0, amount: -0.5, tag: 'Otros' }
				]
			},
			TODAY
		)
	).toEqual({
		date: '2026-10-24',
		store: 'Mercadona',
		category: 'Supermercado',
		total: 3219,
		lines: [
			{ text: '1 LECHE ENTERA 6X1L', quantity: 1, amount: 612, tag: 'Lácteos y huevos' },
			{ text: '0,612 kg PLATANO', quantity: 0.612, amount: 122, tag: 'Fruta y verdura' },
			{ text: 'DESCUENTO', quantity: null, amount: -50, tag: 'Otros' }
		]
	});
});

test('what it could not read: guessed, to correct', () => {
	expect(
		draftFromAnswer(
			{
				store: '  ',
				date: '2027-01-01',
				total: 0,
				category: 'Caprichos',
				lines: [
					{ text: 'PAN', quantity: 2, amount: 1.3, tag: 'Pan' },
					{ text: '', quantity: 1, amount: 3 },
					{ text: 'ZUMO', quantity: 1, amount: 'mucho' }
				]
			},
			TODAY
		)
	).toEqual({
		date: TODAY,
		store: '',
		category: 'Otros',
		total: 130,
		lines: [{ text: 'PAN', quantity: 2, amount: 130, tag: 'Otros' }]
	});
	expect(draftFromAnswer(null, TODAY)).toEqual({
		date: TODAY,
		store: '',
		category: 'Otros',
		total: 0,
		lines: []
	});
});

test('the shops already written down, in the prompt as they are', () => {
	expect(receiptPrompt([])).not.toContain('Tiendas donde');
	expect(receiptPrompt(['Don Market', 'Mercadona'])).toContain(
		'Tiendas donde ya se ha comprado: Don Market, Mercadona.'
	);
});

test('a photo with several: each one apart, with its currency; an empty one is not one', () => {
	const one = { store: 'Bar Pepe', date: TODAY, total: 12, category: 'Restaurantes', lines: [] };
	const read = draftsFromAnswer(
		{
			tickets: [
				{ ...one, currency: 'EUR' },
				{ ...one, store: 'Pret', total: 5.5, currency: 'gbp' },
				{ store: '', date: '', total: 0, currency: '', category: 'Otros', lines: [] }
			]
		},
		TODAY
	);
	expect(read.map((r) => [r.draft.store, r.draft.total, r.currency])).toEqual([
		['Bar Pepe', 1200, 'EUR'],
		['Pret', 550, 'GBP']
	]);
	expect(draftsFromAnswer({ tickets: [] }, TODAY)).toEqual([]);
	expect(draftsFromAnswer(null, TODAY)).toEqual([]);
	expect(receiptPrompt([], true)).toContain('uno o varios tickets');
	expect(receiptPrompt([])).toStartWith('Es la foto de un ticket de compra');
});
