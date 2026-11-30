import { expect, mock, test } from 'bun:test';
import { offerFromBill, simulate, type SimBill, type TariffOffer } from 'comun/bill-simulation.ts';
import { parseBillDetails } from 'comun/bills.ts';
import type { SimulationView } from './simulation-view.ts';

// Only the words: the bills and plugs are read elsewhere.
mock.module('#lib/server/expenses/bills.ts', () => ({ billsOf: async () => [] }));
mock.module('#lib/server/energy/plug-loads.ts', () => ({ plugLoadsOf: async () => [] }));
const { describeSimulation, missingIn } = await import('./simulation-view.ts');

/** What Preguntar is told of Energía → Simulación (#232): Seilide's figures, in words. */

const BILL: SimBill = {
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
		powerPrice: [
			{ name: 'P1', value: 0.075902 },
			{ name: 'P2', value: 0.0019875 }
		],
		maxPower: [{ name: 'P1', value: 3.1 }],
		unitPrice: 0.198,
		pricing: 'fijo'
	})
};

function view(offers: TariffOffer[], extra: Partial<SimulationView> = {}): SimulationView {
	const own = offerFromBill(BILL)!;
	const all = [own, ...offers];
	return {
		own,
		offers: all,
		simulation: simulate([BILL], all),
		shift: 0,
		ownUnmoved: null,
		plugs: [],
		moved: [],
		demand: { P1: 3.1, P2: null },
		latest: { store: 'Pepeenergy', details: BILL.details },
		incomplete: [],
		slots: [],
		waiting: null,
		...extra
	};
}

test('the tariffs, the year with each against their own, the maxímetro and each bill', () => {
	const cheap: TariffOffer = {
		name: 'Barata',
		energy: { kind: 'fijo', price: 0.1 },
		powerPrice: { P1: 0.075902, P2: 0.0019875 },
		power: null,
		monthlyFee: 0,
		promo: { percent: 20, months: 6 }
	};
	const text = describeSimulation(view([cheap]));
	expect(text).toContain('Tarifa de sus facturas (Pepeenergy): «Tu tarifa»: 0,198 €/kWh');
	expect(text).toContain('Comparada con «Barata»: 0,1 €/kWh a todas horas');
	expect(text).toContain('promoción −20 % en la energía 6 meses');
	expect(text).toContain(
		'- Barata: 47,73 €, 34,90 € menos que su tarifa calculada igual; el primer año con la promoción, 40,60 €'
	);
	expect(text).toContain('3,1 kW en punta');
	expect(text).toContain('El último año (1 factura, 30 días): pagado 83,09 €');
	expect(text).toContain('Con precio fijo a todas horas, mover consumo al valle no ahorra nada');
	expect(text).toContain('- 2026-09-01 a 2026-09-30 (30 días): 83,09 €');
});

test('no bills: said, nothing made up', () => {
	const empty = { ...view([]), simulation: simulate([], []) };
	expect(describeSimulation(empty)).toContain('Aún no hay facturas de luz');
});

test('an offer begun but not complete: what is missing, said; untouched or complete, nothing', () => {
	const q = (s: string) => new URLSearchParams(s);
	// The page fills the kind, the unit and the power's prices: not begun.
	expect(
		missingIn(q('a_tipo=fijo&a_unidad=dia&a_pp1=0,08&a_pp2=0,002&a_precio='), 'a_')
	).toBeNull();
	expect(missingIn(q('a_tipo=fijo&a_pp1=0,08&a_pp2=0,002&a_precio=0,12'), 'a_')).toBeNull();
	// With «€» it is understood too.
	expect(missingIn(q('a_tipo=fijo&a_pp1=0,08&a_pp2=0,002&a_precio=0,12 €'), 'a_')).toBeNull();
	expect(missingIn(q('a_nombre=Octopus&a_tipo=fijo&a_pp1=0,08&a_pp2=0,002'), 'a_')).toBe(
		'falta el precio de la energía (o no es un número)'
	);
	expect(missingIn(q('b_tipo=periodos&b_p1=0,2&b_p2=&b_p3=x&b_pp1=&b_pp2=0,002'), 'b_')).toBe(
		'falta el precio de la energía en llano, valle y el precio de la potencia (o no es un número)'
	);
	expect(
		describeSimulation(view([], { incomplete: [{ name: 'Octopus', why: 'falta x' }] }))
	).toContain('«Octopus» no se calcula: falta x.');
});
