import { describe, expect, test } from 'bun:test';
import { offerFieldsFromAnswer } from './offer-parse.ts';

describe('a light offer, as read', () => {
	test('by periods, with its promotion: the form’s fields under its letter', () => {
		expect(
			offerFieldsFromAnswer(
				{
					name: 'Octopus Relax',
					pricing: 'periodos',
					energyPrice: 0,
					punta: 0.21,
					llano: 0.15,
					valle: 0.09,
					powerPunta: 2.5,
					powerValle: 0.3,
					powerUnit: 'mes',
					monthlyFee: 0,
					promoPercent: 15,
					promoMonths: 12
				},
				'b_'
			)
		).toEqual({
			b_nombre: 'Octopus Relax',
			b_tipo: 'periodos',
			b_p1: '0,21',
			b_p2: '0,15',
			b_p3: '0,09',
			b_pp1: '2,5',
			b_pp2: '0,3',
			b_unidad: 'mes',
			b_promo: '15',
			b_meses: '12'
		});
	});

	test('one price, one power price for both; what it does not say, left out', () => {
		expect(
			offerFieldsFromAnswer(
				{
					name: '',
					pricing: 'fijo',
					energyPrice: 0.1299999,
					punta: 0,
					llano: 0,
					valle: 0,
					powerPunta: 0.08,
					powerValle: 0,
					powerUnit: 'otra',
					monthlyFee: 3.5,
					promoPercent: 120,
					promoMonths: 6
				},
				'a_'
			)
		).toEqual({
			a_tipo: 'fijo',
			a_precio: '0,13',
			a_pp1: '0,08',
			a_pp2: '0,08',
			a_unidad: 'dia',
			a_cuota: '3,5'
		});
		expect(offerFieldsFromAnswer(null, 'a_')).toEqual({ a_tipo: 'fijo', a_unidad: 'dia' });
	});
});
