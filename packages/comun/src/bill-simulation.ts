import { billDays, type BillInput, type BillPeriod } from './bills.ts';

/**
 * «¿Y si…?» (#232): what each light bill would have cost with another tariff, from what it says was
 * consumed (in each period, for a tariff by periods) and the power contracted. A bill is worked out
 * as Spanish ones are: power (kW × €/kW·day × days) and energy, the electricity tax on them, the
 * meter and the bono social, a monthly fee if the offer has one, and VAT on everything. What each
 * company adds or takes off besides (its own fee, an insurance, a discount) is not known for
 * another: so the same tariff as now, worked out, is shown beside what was paid, to see how near.
 * Worked out here, exactly: no AI.
 */

export type PeriodPrices = { P1: number; P2: number; P3: number };

export interface TariffOffer {
	name: string;
	/** €/kWh before taxes: one at all hours, or one per period (punta, llano, valle). */
	energy: { kind: 'fijo'; price: number } | ({ kind: 'periodos' } & PeriodPrices);
	/** € per kW and day before taxes, punta and valle. */
	powerPrice: { P1: number; P2: number };
	/** kW contracted; null, as each bill. */
	power: { P1: number; P2: number } | null;
	/** € a month before taxes: the company's fee and what it sells with it (a «mantenimiento»). */
	monthlyFee: number;
	/** Off the energy for the first months, as offers hook with: then the price as it is. */
	promo?: Promo | null;
}

/** «-20 % en la energía los 6 primeros meses». */
export interface Promo {
	percent: number;
	months: number;
}

/**
 * What is played with besides the tariff, the same for all of them: how much of what is used in
 * punta (P1) is moved to valle (P3), in % (the washing machine at night). Only tariffs by periods
 * notice it: with one price, a kWh costs the same at any hour.
 */
export interface Scenario {
	shift: number;
	/**
	 * The kWh of punta and llano that go to valle in a bill (the appliances moved, from their plugs):
	 * as much as the bill has. Before `shift`, which takes from what is left.
	 */
	toValley?: (bill: SimBill) => { P1: number; P2: number } | null;
}

/** In each bill: the scenario, and how much is taken off the energy (0 to 1), by a promotion. */
export interface BillOptions {
	shift?: number;
	discount?: number;
	toValley?: { P1: number; P2: number } | null;
}

/** The meter's rent, € a day (Orden ITC/3860/2007), and the bono social, € a month: regulated. */
export const METER_PER_DAY = 0.02663;
export const BONO_SOCIAL_PER_MONTH = 0.75;
/** As in Spain since 2021 when a bill does not say them, in %. */
export const ELECTRICITY_TAX = 5.11269632;
export const VAT = 21;

/** What the bills say: a light bill as Facturas has it. */
export type SimBill = Pick<BillInput, 'periodStart' | 'periodEnd' | 'consumption' | 'details'> & {
	id: number;
	/** Paid, cents. */
	total: number;
};

export interface SimResult {
	/** Cents with taxes; null if the bill does not say enough (the reason). */
	cents: number | null;
	missing: string | null;
}

const PERIODS = ['P1', 'P2', 'P3'] as const;

/** «P1», «P1 (Punta)», «Valle»: which. */
function periodOf(name: string): (typeof PERIODS)[number] | null {
	const word = name.toLowerCase().match(/p[123]|punta|llano|valle/)?.[0];
	if (!word) return null;
	return word === 'punta'
		? 'P1'
		: word === 'llano'
			? 'P2'
			: word === 'valle'
				? 'P3'
				: (word.toUpperCase() as 'P1' | 'P2' | 'P3');
}

/** A list of periods as P1, P2, P3; null if one of `need` is not there. */
function byPeriod(list: BillPeriod[], need: readonly string[]) {
	const out: Partial<Record<string, number>> = {};
	for (const p of list) {
		const name = periodOf(p.name);
		if (name) out[name] = (out[name] ?? 0) + p.value;
	}
	return need.every((n) => out[n] !== undefined) ? (out as Record<string, number>) : null;
}

/** One bill with one tariff. */
export function simulateBill(
	bill: SimBill,
	offer: TariffOffer,
	{ shift = 0, discount = 0, toValley = null }: BillOptions = {}
): SimResult {
	const days = billDays(bill);
	let energy: number;
	if (offer.energy.kind === 'fijo') {
		if (bill.consumption === null) return { cents: null, missing: 'no dice lo consumido' };
		energy = bill.consumption * offer.energy.price;
	} else {
		const used = byPeriod(bill.details.consumption, PERIODS);
		if (!used) return { cents: null, missing: 'no dice lo consumido en punta, llano y valle' };
		const fromP1 = Math.min(Math.max(toValley?.P1 ?? 0, 0), used.P1!);
		const fromP2 = Math.min(Math.max(toValley?.P2 ?? 0, 0), used.P2!);
		const P1 = used.P1! - fromP1;
		const moved = (P1 * Math.min(Math.max(shift, 0), 100)) / 100;
		const kwh = { P1: P1 - moved, P2: used.P2! - fromP2, P3: used.P3! + fromP1 + fromP2 + moved };
		const prices = offer.energy;
		energy = PERIODS.reduce((sum, p) => sum + kwh[p] * prices[p], 0);
	}
	energy *= 1 - Math.min(Math.max(discount, 0), 1);
	const kw = offer.power ?? byPeriod(bill.details.power, ['P1', 'P2']);
	if (!kw) return { cents: null, missing: 'no dice la potencia contratada' };
	const power = (kw.P1 * offer.powerPrice.P1 + kw.P2 * offer.powerPrice.P2) * days;
	const months = (days * 12) / 365;
	const tax = power + energy;
	const electricityTax = tax * ((bill.details.electricityTax ?? ELECTRICITY_TAX) / 100);
	const base =
		tax +
		electricityTax +
		METER_PER_DAY * days +
		BONO_SOCIAL_PER_MONTH * months +
		offer.monthlyFee * months;
	const total = base * (1 + (bill.details.vat ?? VAT) / 100);
	return { cents: Math.round(total * 100), missing: null };
}

/**
 * The tariff a bill says it has, as an offer: its energy price (by period if it gives them) and
 * its power's. Null if it does not say them.
 */
export function offerFromBill(bill: SimBill, name = 'Tu tarifa'): TariffOffer | null {
	const d = bill.details;
	const powerPrice = byPeriod(d.powerPrice, ['P1', 'P2']);
	if (!powerPrice) return null;
	const prices = byPeriod(d.energyPrice, PERIODS);
	const energy: TariffOffer['energy'] | null =
		prices && d.pricing !== 'fijo'
			? { kind: 'periodos', P1: prices.P1!, P2: prices.P2!, P3: prices.P3! }
			: d.unitPrice
				? { kind: 'fijo', price: d.unitPrice }
				: null;
	if (!energy) return null;
	return {
		name,
		energy,
		powerPrice: { P1: powerPrice.P1!, P2: powerPrice.P2! },
		power: null,
		monthlyFee: 0
	};
}

export interface Simulation {
	/** The bills used, the latest first: what was paid and each tariff's. */
	bills: {
		id: number;
		periodStart: string;
		periodEnd: string;
		paid: number;
		offers: SimResult[];
	}[];
	/**
	 * Over the bills of the last year (all of them, if less): days, paid, each tariff's sum (null if
	 * one bill is missing), and with its promotion, as if taken at the year's start (null without one).
	 */
	year: {
		bills: number;
		days: number;
		paid: number;
		offers: (number | null)[];
		withPromo: (number | null)[];
	};
}

/** Bills within this many days of the latest's end count in the year. */
const YEAR_DAYS = 365;

/** Each light bill with each tariff, and the last year's sums. `bills`, the latest first. */
export function simulate(
	bills: SimBill[],
	offers: TariffOffer[],
	{ shift, toValley: moves }: Scenario = { shift: 0 }
): Simulation {
	const valley = new Map(bills.map((b) => [b.id, moves?.(b) ?? null]));
	const rows = bills.map((b) => ({
		id: b.id,
		periodStart: b.periodStart,
		periodEnd: b.periodEnd,
		paid: b.total,
		offers: offers.map((o) => simulateBill(b, o, { shift, toValley: valley.get(b.id) }))
	}));
	const latest = bills[0]?.periodEnd;
	const from = latest
		? new Date(Date.parse(`${latest}T12:00:00Z`) - YEAR_DAYS * 86_400_000)
				.toISOString()
				.slice(0, 10)
		: '';
	const inYear = rows.filter((r) => r.periodStart > from);
	const yearBills = bills.filter((b) => b.periodStart > from);
	const start = yearBills.at(-1)?.periodStart ?? '';
	const sum = (results: SimResult[]) =>
		results.every((r) => r.cents !== null) ? results.reduce((n, r) => n + r.cents!, 0) : null;
	return {
		bills: rows,
		year: {
			bills: inYear.length,
			days: inYear.reduce((sum, r) => sum + billDays(r), 0),
			paid: inYear.reduce((sum, r) => sum + r.paid, 0),
			offers: offers.map((_, i) =>
				inYear.every((r) => r.offers[i]!.cents !== null)
					? inYear.reduce((sum, r) => sum + r.offers[i]!.cents!, 0)
					: null
			),
			withPromo: offers.map((o) =>
				o.promo && o.promo.percent > 0 && o.promo.months > 0
					? sum(
							yearBills.map((b) =>
								simulateBill(b, o, {
									shift,
									toValley: valley.get(b.id),
									discount: (o.promo!.percent / 100) * promoShare(b, start, o.promo!.months)
								})
							)
						)
					: null
			)
		}
	};
}

const DAY = 86_400_000;
const time = (day: string) => Date.parse(`${day}T12:00:00Z`);

/** How much of a bill falls in a promotion's months from `start`: 0 to 1, by its days. */
export function promoShare(
	bill: Pick<SimBill, 'periodStart' | 'periodEnd'>,
	start: string,
	months: number
) {
	const begin = new Date(time(start));
	begin.setUTCMonth(begin.getUTCMonth() + months);
	// Days in it, both ends included as the bills: up to the day before it ends.
	const end = begin.getTime() - DAY;
	const from = Math.max(time(bill.periodStart), time(start));
	const to = Math.min(time(bill.periodEnd), end);
	const inside = to < from ? 0 : Math.round((to - from) / DAY) + 1;
	return Math.min(inside / billDays(bill), 1);
}

/**
 * The highest power demanded in each period that the bills say (the maxímetro): under it, a lower
 * power contracted would have tripped. Null if none says it.
 */
export function highestDemand(bills: SimBill[]): { P1: number | null; P2: number | null } | null {
	let P1: number | null = null;
	let P2: number | null = null;
	for (const b of bills) {
		const list = b.details.maxPower;
		// One without a period (as bill-analysis.ts takes it): the same for both.
		const one = list.length === 1 && !periodOf(list[0]!.name) ? list[0]!.value : null;
		const max = byPeriod(list, [])!;
		const p1 = max.P1 ?? one;
		const p2 = max.P2 ?? one;
		if (p1 != null) P1 = Math.max(P1 ?? 0, p1);
		if (p2 != null) P2 = Math.max(P2 ?? 0, p2);
	}
	return P1 === null && P2 === null ? null : { P1, P2 };
}
