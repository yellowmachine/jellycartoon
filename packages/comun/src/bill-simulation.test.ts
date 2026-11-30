import { describe, expect, test } from 'bun:test';
import { parseBillDetails } from './bills.ts';
import {
	highestDemand,
	offerFromBill,
	promoShare,
	simulate,
	simulateBill,
	type SimBill
} from './bill-simulation.ts';

/** Pepeenergy, September 2026, «Precio estable», 2.0TD: 83,09 € paid. */
const SEPT: SimBill = {
	id: 1,
	periodStart: '2026-09-01',
	periodEnd: '2026-09-30',
	consumption: 280,
	total: 8309,
	details: parseBillDetails({
		consumption: [
			{ name: 'P1', value: 91 },
			{ name: 'P2', value: 66 },
			{ name: 'P3', value: 123 }
		],
		power: [
			{ name: 'P1', value: 3.45 },
			{ name: 'P2', value: 3.45 }
		],
		// 2,308701 and 0,060452 €/kW·mes, by the day.
		powerPrice: [
			{ name: 'P1', value: 0.075902 },
			{ name: 'P2', value: 0.0019875 }
		],
		unitPrice: 0.198,
		pricing: 'fijo',
		electricityTax: 5.1127,
		vat: 21
	})
};

describe('¿Y si…?', () => {
	test('its own tariff, worked out: within 1 % of what was paid', () => {
		const own = offerFromBill(SEPT)!;
		expect(own).toMatchObject({ energy: { kind: 'fijo', price: 0.198 }, power: null });
		const { cents } = simulateBill(SEPT, own);
		expect(Math.abs(cents! - SEPT.total) / SEPT.total).toBeLessThan(0.01);
	});

	test('by periods: each period’s kWh at its price; less power, less paid', () => {
		const offer = {
			name: 'Tres periodos',
			energy: { kind: 'periodos' as const, P1: 0.25, P2: 0.18, P3: 0.12 },
			powerPrice: { P1: 0.075902, P2: 0.0019875 },
			power: null,
			monthlyFee: 0
		};
		const periods = simulateBill(SEPT, offer).cents!;
		const flat = simulateBill(SEPT, offerFromBill(SEPT)!).cents!;
		// 91 × 0,25 + 66 × 0,18 + 123 × 0,12 = 49,39 € of energy, against 55,44 €.
		expect(Math.abs(flat - periods - (55.44 - 49.39) * 1.051127 * 1.21 * 100)).toBeLessThanOrEqual(
			1
		);
		const lower = simulateBill(SEPT, { ...offer, power: { P1: 3.3, P2: 3.3 } }).cents!;
		expect(lower).toBeLessThan(periods);
	});

	test('what a bill does not say: not made up', () => {
		const bare = { ...SEPT, details: parseBillDetails({ unitPrice: 0.198 }) };
		const offer = offerFromBill(SEPT)!;
		expect(simulateBill(bare, offer)).toEqual({
			cents: null,
			missing: 'no dice la potencia contratada'
		});
		expect(
			simulateBill(bare, {
				...offer,
				power: { P1: 3.45, P2: 3.45 },
				energy: { kind: 'periodos', P1: 0.2, P2: 0.2, P3: 0.2 }
			}).missing
		).toBe('no dice lo consumido en punta, llano y valle');
		expect(offerFromBill(bare)).toBeNull();
	});

	test('the year: the bills of the last 365 days, and each tariff’s sum', () => {
		const old = { ...SEPT, id: 0, periodStart: '2025-08-01', periodEnd: '2025-08-31' };
		const aug = { ...SEPT, id: 2, periodStart: '2026-08-01', periodEnd: '2026-08-31' };
		const sim = simulate([SEPT, aug, old], [offerFromBill(SEPT)!]);
		expect(sim.bills).toHaveLength(3);
		expect(sim.year).toMatchObject({ bills: 2, days: 61, paid: 2 * 8309 });
		expect(sim.year.offers[0]).toBe(
			sim.bills[0]!.offers[0]!.cents! + sim.bills[1]!.offers[0]!.cents!
		);
	});
});

describe('¿Y si…? with what the companies play with', () => {
	const periods = {
		name: 'Tres periodos',
		energy: { kind: 'periodos' as const, P1: 0.25, P2: 0.18, P3: 0.12 },
		powerPrice: { P1: 0.075902, P2: 0.0019875 },
		power: null,
		monthlyFee: 0
	};

	test('moving punta to valle: cheaper by periods, the same with one price', () => {
		const before = simulateBill(SEPT, periods).cents!;
		const after = simulateBill(SEPT, periods, { shift: 50 }).cents!;
		// 45,5 kWh from 0,25 to 0,12 €: 5,915 € of energy, with its taxes.
		expect(Math.abs(before - after - 5.915 * 1.051127 * 1.21 * 100)).toBeLessThanOrEqual(1);
		const own = offerFromBill(SEPT)!;
		expect(simulateBill(SEPT, own, { shift: 50 })).toEqual(simulateBill(SEPT, own));
	});

	test('a promotion: off the energy of the months it lasts, as if taken at the year’s start', () => {
		const oct = { ...SEPT, id: 3, periodStart: '2026-10-01', periodEnd: '2026-10-31' };
		const offer = { ...periods, promo: { percent: 20, months: 1 } };
		const sim = simulate([oct, SEPT], [periods, offer]);
		expect(sim.year.withPromo[0]).toBeNull();
		const full = simulateBill(SEPT, offer).cents!;
		const off = simulateBill(SEPT, offer, { discount: 0.2 }).cents!;
		expect(off).toBeLessThan(full);
		// September is the first month; October, already without it.
		expect(sim.year.withPromo[1]).toBe(off + simulateBill(oct, offer).cents!);
		expect(sim.year.offers[1]).toBe(full + simulateBill(oct, offer).cents!);
	});

	test('the share of a bill in a promotion, by days', () => {
		expect(promoShare(SEPT, '2026-09-01', 1)).toBe(1);
		expect(
			promoShare({ periodStart: '2026-09-16', periodEnd: '2026-10-15' }, '2026-08-01', 2)
		).toBe(0.5);
		expect(promoShare(SEPT, '2026-06-01', 3)).toBe(0);
	});

	test('the highest power demanded: by period, or one for both', () => {
		const said = (maxPower: { name: string; value: number }[]) => ({
			...SEPT,
			details: parseBillDetails({ ...SEPT.details, maxPower })
		});
		expect(highestDemand([SEPT])).toBeNull();
		expect(
			highestDemand([
				said([
					{ name: 'P1', value: 2.9 },
					{ name: 'P2', value: 1.2 }
				]),
				said([{ name: 'P1 (Punta)', value: 3.1 }])
			])
		).toEqual({ P1: 3.1, P2: 1.2 });
		expect(highestDemand([said([{ name: 'Maxímetro', value: 2.5 }])])).toEqual({
			P1: 2.5,
			P2: 2.5
		});
	});

	test('appliances to valle: as much as the bill has, before the slider', () => {
		const before = simulateBill(SEPT, periods).cents!;
		const moved = simulateBill(SEPT, periods, { toValley: { P1: 10, P2: 6 } }).cents!;
		// 10 kWh from 0,25 and 6 from 0,18 to 0,12 €: 1,66 € of energy, with its taxes.
		expect(Math.abs(before - moved - 1.66 * 1.051127 * 1.21 * 100)).toBeLessThanOrEqual(1);
		// More than the bill has in punta: only what it has (91 kWh).
		expect(simulateBill(SEPT, periods, { toValley: { P1: 500, P2: 0 } })).toEqual(
			simulateBill(SEPT, periods, { shift: 100 })
		);
		const sim = simulate([SEPT], [periods], { shift: 0, toValley: () => ({ P1: 10, P2: 6 }) });
		expect(sim.year.offers[0]).toBe(moved);
	});
});
