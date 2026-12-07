import { describe, expect, test } from 'bun:test';
import { linkOrder, looksLikeLightOffer } from './shared-link.ts';

test('the likeliest first: a podcast, a recipe, a product, else a note to read later', () => {
	const is = { wish: false, recipe: false, podcast: false, canWish: true, canNote: true };
	expect(linkOrder({ ...is, podcast: true })).toEqual(['podcast', 'receta', 'deseos', 'notas']);
	expect(linkOrder({ ...is, recipe: true })).toEqual(['receta', 'deseos', 'notas']);
	expect(linkOrder({ ...is, wish: true })).toEqual(['deseos', 'receta', 'notas']);
	expect(linkOrder(is)).toEqual(['notas', 'receta', 'deseos']);
	// A child: no Notas; no list to write in, no wishes.
	expect(linkOrder({ ...is, canNote: false, canWish: false })).toEqual(['receta']);
	// A carrier's page: the tracking first, for a grown-up; any other link, it is offered last.
	expect(linkOrder({ ...is, wish: true, tracking: true, canTrack: true })).toEqual([
		'envio',
		'receta',
		'deseos',
		'notas'
	]);
	expect(linkOrder({ ...is, canTrack: true })).toEqual(['notas', 'receta', 'deseos', 'envio']);
	expect(linkOrder({ ...is, tracking: true, canTrack: false })).toEqual([
		'notas',
		'receta',
		'deseos'
	]);
});

describe('a light offer', () => {
	test('a company’s site, or a page with prices per kWh and the power', () => {
		expect(looksLikeLightOffer('www.octopusenergy.es', null)).toBe(true);
		expect(looksLikeLightOffer('octopusenergy.es', null)).toBe(true);
		expect(looksLikeLightOffer('notoctopusenergy.es', null)).toBe(false);
		expect(
			looksLikeLightOffer('comparador.example', 'Energía 0,129 €/kWh · Potencia 0,08 €/kW día')
		).toBe(true);
		expect(looksLikeLightOffer('tienda.example', 'Nevera A++, consumo 150 kWh al año, 499 €')).toBe(
			false
		);
		expect(looksLikeLightOffer('tienda.example', null)).toBe(false);
	});
});
