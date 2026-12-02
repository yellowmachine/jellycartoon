import {
	highestDemand,
	offerFromBill,
	simulate,
	type SimBill,
	type TariffOffer
} from 'comun/bill-simulation.ts';
import { billDays } from 'comun/bills.ts';
import { euros } from 'comun/expenses.ts';
import { movable, PLUG_LOADS, toValley } from '#lib/plug-load.ts';
import { inUse, SLOTS, slotName, waitingName } from '#lib/simulation-offers.ts';
import { plugLoadsOf, type PlugLoadView } from '#lib/server/energy/plug-loads.ts';
import { billsOf } from '#lib/server/expenses/bills.ts';
import type { Kitchen } from '#lib/server/fridge.ts';

/**
 * Energía → Simulación worked out (#232): the light bills with the tariff they say and with up to
 * two others in `?a_…` and `?b_…`, the appliances moved to valle (`?aparato`, by what each plug
 * used: plug-load.ts) and `?mover`: how much of the rest of punta. The page shows it; Preguntar is
 * told of it in words (describeSimulation), the same numbers.
 */

/**
 * The simulation this device last had open (its address' query), for «📥 A Seilide» to add an
 * offer to it (#669): in a cookie, as each device has its own.
 */
export const OPEN_COOKIE = 'simulacion';
export const MAX_OPEN = 3000;
export const OPEN_COOKIE_OPTIONS = {
	path: '/',
	httpOnly: true,
	sameSite: 'lax' as const,
	maxAge: 60 * 60 * 24 * 60
};

/** Whether a plug's use can be moved: learned, and not fixed. */
const canMove = (p: PlugLoadView) =>
	!p.learning && p.learned !== null && movable(p.learned, p.load) > 0;

/** What the plugs moved take from punta and llano in a bill. */
function movedBy(plugs: PlugLoadView[]) {
	return (b: SimBill) =>
		plugs.reduce(
			(sum, p) => {
				const m = toValley(p.learned!, p.load, b);
				return { P1: sum.P1 + m.P1, P2: sum.P2 + m.P2 };
			},
			{ P1: 0, P2: 0 }
		);
}

/** How the power's price is given in an offer: per kW and day, month or year. */
const PER_DAY = { dia: 1, mes: 12 / 365, año: 1 / 365 } as const;
type PowerUnit = keyof typeof PER_DAY;

/** «0,198», «0.198» or «0,198 €»: a number; empty or nonsense, null. */
function num(q: URLSearchParams, key: string) {
	const raw = (q.get(key) ?? '').replace(/€|\s/g, '').replace(',', '.');
	const n = raw === '' ? NaN : Number(raw);
	return Number.isFinite(n) && n >= 0 && n < 1000 ? n : null;
}

/** The offer typed in under `prefix`; null if not complete. */
function offerOf(q: URLSearchParams, prefix: string): TariffOffer | null {
	const kind = q.get(`${prefix}tipo`);
	const unit = (q.get(`${prefix}unidad`) ?? 'dia') as PowerUnit;
	const factor = PER_DAY[unit] ?? 1;
	const pp1 = num(q, `${prefix}pp1`);
	const pp2 = num(q, `${prefix}pp2`);
	if (pp1 === null || pp2 === null) return null;
	let energy: TariffOffer['energy'];
	if (kind === 'periodos') {
		const [P1, P2, P3] = ['p1', 'p2', 'p3'].map((p) => num(q, `${prefix}${p}`));
		if (!P1 || !P2 || !P3) return null;
		energy = { kind: 'periodos', P1, P2, P3 };
	} else {
		const price = num(q, `${prefix}precio`);
		if (!price) return null;
		energy = { kind: 'fijo', price };
	}
	const percent = num(q, `${prefix}promo`);
	const months = num(q, `${prefix}meses`);
	const kw1 = num(q, `${prefix}kw1`);
	const kw2 = num(q, `${prefix}kw2`);
	return {
		name: (q.get(`${prefix}nombre`) ?? '').trim().slice(0, 40) || slotName(prefix),
		energy,
		powerPrice: { P1: pp1 * factor, P2: pp2 * factor },
		power: kw1 && kw2 ? { P1: kw1, P2: kw2 } : null,
		monthlyFee: num(q, `${prefix}cuota`) ?? 0,
		promo:
			percent && months && percent < 100 && months <= 24
				? { percent, months: Math.round(months) }
				: null
	};
}

/**
 * An offer begun but not complete enough to work out: what is missing, in words; null if it is
 * complete, or nothing was typed in it. Said, instead of leaving it out without a word.
 */
export function missingIn(q: URLSearchParams, prefix: string): string | null {
	if (!inUse(q, prefix)) return null;
	if (offerOf(q, prefix)) return null;
	const bad = (key: string) => num(q, `${prefix}${key}`) === null || !num(q, `${prefix}${key}`);
	const missing: string[] = [];
	if (q.get(`${prefix}tipo`) === 'periodos') {
		const periods = [
			['p1', 'punta'],
			['p2', 'llano'],
			['p3', 'valle']
		].filter(([k]) => bad(k!));
		if (periods.length)
			missing.push(`el precio de la energía en ${periods.map(([, name]) => name).join(', ')}`);
	} else if (bad('precio')) missing.push('el precio de la energía');
	if (num(q, `${prefix}pp1`) === null || num(q, `${prefix}pp2`) === null)
		missing.push('el precio de la potencia');
	return missing.length
		? `falta ${missing.join(' y ')} (o no es un número)`
		: 'algún número no se entiende';
}

/** The simulation `query` asks for, with the family's light bills and plugs. */
export async function simulationOf(k: Kitchen, query: URLSearchParams) {
	const bills = await billsOf(k, 'Luz');
	const own = bills.map((b) => offerFromBill(b)).find((o) => o !== null) ?? null;
	const typed = SLOTS.map((p) => offerOf(query, p));
	const offers = [...(own ? [own] : []), ...typed.flatMap((o) => (o ? [o] : []))];
	const shift = Math.min(Math.round(num(query, 'mover') ?? 0), 100);
	const plugs = await plugLoadsOf(k);
	const asked = new Set(query.getAll('aparato'));
	const moved = plugs.filter((p) => asked.has(p.id) && canMove(p));
	const simulation = simulate(bills, offers, {
		shift,
		toValley: moved.length ? movedBy(moved) : undefined
	});
	// Each one's alone, against nothing moved: what it saves a year with each tariff.
	const still = simulate(bills, offers).year.offers;
	const saving = (p: PlugLoadView) =>
		simulate(bills, offers, { shift: 0, toValley: movedBy([p]) }).year.offers.map((c, i) =>
			c === null || still[i] == null ? null : still[i]! - c
		);
	return {
		own,
		offers,
		simulation,
		shift,
		/** With your tariff and nothing moved: what moving saves, when it is by periods. */
		ownUnmoved: own && (shift || moved.length) && own.energy.kind === 'periodos' ? still[0] : null,
		plugs: plugs.map((p) => ({ ...p, canMove: canMove(p), saving: canMove(p) ? saving(p) : null })),
		moved: moved.map((p) => p.id),
		/** The highest kW the bills say were demanded: under it, a lower power would have tripped. */
		demand: highestDemand(bills),
		latest: bills[0] ? { store: bills[0].store, details: bills[0].details } : null,
		/** The offers begun but left out, and why: said on the page. */
		incomplete: SLOTS.flatMap((p) => {
			const why = missingIn(query, p);
			const name = (query.get(`${p}nombre`) ?? '').trim().slice(0, 40);
			return why ? [{ name: name || slotName(p), why }] : [];
		}),
		/** The offers begun (A to D), to show their forms; and one waiting for a free one (#669). */
		slots: SLOTS.filter((p) => inUse(query, p)),
		waiting: waitingName(query)
	};
}

/** Plugs by name or id, as the AI says them: their ids, or which are not there. */
export async function plugIds(k: Kitchen, said: unknown[]): Promise<string[] | string> {
	const plugs = await plugLoadsOf(k);
	const wanted = said.filter((a): a is string => typeof a === 'string');
	const ids = wanted.map(
		(a) => plugs.find((p) => p.id === a || p.name.toLowerCase() === a.trim().toLowerCase())?.id
	);
	const unknown = wanted.filter((_, i) => !ids[i]);
	if (unknown.length) return `No hay ningún enchufe «${unknown.join('», «')}».`;
	return ids as string[];
}

export type SimulationView = Awaited<ReturnType<typeof simulationOf>>;

const price = (n: number, digits = 4) =>
	n.toLocaleString('es-ES', { maximumFractionDigits: digits });
const kw = (n: number) => `${price(n, 2)} kW`;

function offerText(o: TariffOffer) {
	const energy =
		o.energy.kind === 'fijo'
			? `${price(o.energy.price)} €/kWh a todas horas`
			: `punta ${price(o.energy.P1)}, llano ${price(o.energy.P2)} y valle ${price(o.energy.P3)} €/kWh`;
	const parts = [
		energy,
		`potencia ${price(o.powerPrice.P1, 6)} y ${price(o.powerPrice.P2, 6)} €/kW·día`,
		o.power ? `con ${kw(o.power.P1)} en punta y ${kw(o.power.P2)} en valle` : null,
		o.monthlyFee ? `cuota ${price(o.monthlyFee, 2)} €/mes` : null,
		o.promo ? `promoción −${o.promo.percent} % en la energía ${o.promo.months} meses` : null
	];
	return `«${o.name}»: ${parts.filter(Boolean).join(', ')} (sin impuestos)`;
}

/**
 * The simulation as Preguntar is told of it: the tariffs, the last year's sums with each, what is
 * moved and what each plug would save, the bills one by one. The figures are Seilide's: exact.
 */
export function describeSimulation(v: SimulationView): string {
	const { simulation: sim, offers } = v;
	if (!sim.bills.length)
		return 'Aún no hay facturas de luz en Dinero (se añaden en Gastos con «📄 Factura»): sin ellas no se puede simular nada.';
	const lines: string[] = [];
	lines.push(
		v.own
			? `Tarifa de sus facturas (${v.latest?.store ?? 'su comercializadora'}): ${offerText(v.own)}.`
			: 'Sus facturas no dicen los precios de su tarifa: solo se compara con lo pagado.'
	);
	const typed = offers.filter((o) => o !== v.own);
	if (typed.length) for (const o of typed) lines.push(`Comparada con ${offerText(o)}.`);
	else lines.push('No hay ninguna oferta puesta todavía (caben 4: A, B, C y D).');
	if (v.waiting)
		lines.push(`«${v.waiting}» espera sitio: ya hay 4 ofertas; al quitar una, entra en su lugar.`);
	for (const o of v.incomplete)
		lines.push(`«${o.name}» no se calcula: ${o.why}. Díselo para que la complete.`);

	const movedNames = v.plugs.filter((p) => v.moved.includes(p.id)).map((p) => p.name);
	if (movedNames.length || v.shift)
		lines.push(
			`Movido al valle: ${[
				movedNames.length ? `los aparatos ${movedNames.join(', ')}` : null,
				v.shift ? `el ${v.shift} % del resto de la punta` : null
			]
				.filter(Boolean)
				.join(' y ')}.`
		);

	const y = sim.year;
	lines.push(
		`El último año (${y.bills} ${y.bills === 1 ? 'factura' : 'facturas'}, ${y.days} días): pagado ${euros(y.paid)}. Con cada tarifa, con impuestos:`
	);
	offers.forEach((o, i) => {
		const total = y.offers[i];
		const promo = y.withPromo[i];
		const base = v.own ? y.offers[0] : null;
		const vs =
			total != null && base != null && o !== v.own
				? `, ${total < base ? `${euros(base - total)} menos` : `${euros(total - base)} más`} que su tarifa calculada igual`
				: '';
		lines.push(
			`- ${o.name}: ${total == null ? 'no sale (falta algo en alguna factura)' : euros(total)}${vs}${promo != null ? `; el primer año con la promoción, ${euros(promo)}` : ''}`
		);
	});
	if (v.ownUnmoved != null && y.offers[0] != null)
		lines.push(
			`Lo movido ahorra con su tarifa ${euros(v.ownUnmoved - y.offers[0])} al año (sin mover, ${euros(v.ownUnmoved)}).`
		);
	if (v.own?.energy.kind === 'fijo')
		lines.push('Con precio fijo a todas horas, mover consumo al valle no ahorra nada.');

	const demand = v.demand;
	if (demand)
		lines.push(
			`Lo más que han pedido las facturas (maxímetro): ${demand.P1 != null ? `${kw(demand.P1)} en punta` : ''}${demand.P1 != null && demand.P2 != null ? ', ' : ''}${demand.P2 != null ? `${kw(demand.P2)} en valle` : ''}; con menos potencia contratada habría saltado.`
		);
	const latestPower = v.latest?.details.power ?? [];
	if (latestPower.length)
		lines.push(
			`Potencia contratada en la última factura: ${latestPower.map((p) => `${p.name} ${kw(p.value)}`).join(', ')}.`
		);

	if (v.plugs.length) {
		lines.push('Enchufes (lo que ahorraría cada uno al año pasado al valle, con cada tarifa):');
		for (const p of v.plugs) {
			const kind = PLUG_LOADS[p.load].label.toLowerCase();
			const state = p.learning
				? 'aún aprendiendo (menos de 14 días)'
				: !p.canMove
					? 'no se puede mover'
					: (p.saving ?? [])
							.map((s, i) => (s == null ? null : `${offers[i]!.name} ${euros(s)}`))
							.filter(Boolean)
							.join(', ') || 'nada';
			const proposal =
				p.proposal?.kind === 'horario'
					? `; horario propuesto todos los días de ${p.proposal.start} a ${p.proposal.end}`
					: p.proposal?.kind === 'ciclo'
						? `; ciclo de unas ${p.proposal.hours} h, con inicio diferido después de las 0:00`
						: '';
			lines.push(
				`- ${p.name} [enchufe ${p.id}] (${kind}, ${price(p.yearKwh, 0)} kWh al año, ${Math.round(p.inValley * 100)} % ya en valle${v.moved.includes(p.id) ? ', movido' : ''}): ${state}${proposal}`
			);
		}
	}

	lines.push('Factura a factura (la última primero): pagado / cada tarifa:');
	for (const b of sim.bills.slice(0, 12))
		lines.push(
			`- ${b.periodStart} a ${b.periodEnd} (${billDays(b)} días): ${euros(b.paid)} / ${b.offers
				.map(
					(r, i) =>
						`${offers[i]!.name} ${r.cents == null ? `no sale: ${r.missing}` : euros(r.cents)}`
				)
				.join(' / ')}`
		);
	return lines.join('\n');
}
