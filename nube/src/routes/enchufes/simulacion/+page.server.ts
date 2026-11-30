import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	highestDemand,
	offerFromBill,
	simulate,
	type SimBill,
	type TariffOffer
} from 'comun/bill-simulation.ts';
import { isPlugLoad, movable, toValley } from '#lib/plug-load.ts';
import { plugLoadsOf, setPlugLoad, type PlugLoadView } from '#lib/server/energy/plug-loads.ts';
import {
	cleanQuery,
	deleteSimulation,
	saveSimulation,
	simulationsOf
} from '#lib/server/energy/simulations.ts';
import { billsOf } from '#lib/server/expenses/bills.ts';
import { canReadReceipts } from '#lib/server/expenses/receipt.ts';
import { kitchenOf } from '#lib/server/fridge.ts';

/**
 * Energía → Simulación (#232, before Dinero → Facturas → ¿Y si…?): the light bills worked out with
 * the tariff they say and with up to two others typed in or read from the offer, `?a_…` and `?b_…`,
 * with a promotion if they have one; and, for all of them, the appliances moved to valle (`?aparato`,
 * each plug's, by what it used: plug-load.ts) and `?mover`: how much of the rest of punta. A GET
 * form: nothing kept, the link can be shared.
 */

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

/** «0,198» or «0.198»: a number; empty or nonsense, null. */
function num(q: URLSearchParams, key: string) {
	const raw = (q.get(key) ?? '').trim().replace(',', '.');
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
		name:
			(q.get(`${prefix}nombre`) ?? '').trim().slice(0, 40) ||
			(prefix === 'a_' ? 'Oferta A' : 'Oferta B'),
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

export const load: PageServerLoad = async ({ locals, url }) => {
	const k = await kitchenOf(locals.user!.id);
	const bills = (await billsOf(k, 'Luz')).map((b) => ({ ...b, id: b.id, total: b.total }));
	const own = bills.map((b) => offerFromBill(b)).find((o) => o !== null) ?? null;
	const typed = (['a_', 'b_'] as const).map((p) => ({
		prefix: p,
		offer: offerOf(url.searchParams, p)
	}));
	const offers = [...(own ? [own] : []), ...typed.flatMap((t) => (t.offer ? [t.offer] : []))];
	const shift = Math.min(Math.round(num(url.searchParams, 'mover') ?? 0), 100);
	const plugs = await plugLoadsOf(k);
	const asked = new Set(url.searchParams.getAll('aparato'));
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
		/** What was typed, to show it again in the form. */
		asked: Object.fromEntries(url.searchParams),
		simulation,
		shift,
		/** With your tariff and nothing moved: what moving saves, when it is by periods. */
		ownUnmoved: own && (shift || moved.length) && own.energy.kind === 'periodos' ? still[0] : null,
		plugs: plugs.map((p) => ({ ...p, canMove: canMove(p), saving: canMove(p) ? saving(p) : null })),
		moved: moved.map((p) => p.id),
		/** The highest kW the bills say were demanded: under it, a lower power would have tripped. */
		demand: highestDemand(bills),
		canRead: await canReadReceipts(k),
		/** The family's kept ones; `current`, what is open now, as kept (to tell which one it is). */
		saved: await simulationsOf(k),
		current: cleanQuery(url.search),
		latest: bills[0] ? { store: bills[0].store, details: bills[0].details } : null
	};
};

export const actions: Actions = {
	/** How a plug's use can be moved, as the family says; «por su tipo», back to its kind's. */
	load: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const load = form.get('load');
		if (!(await setPlugLoad(locals.user!.id, id, isPlugLoad(load) ? load : null)))
			return fail(404, { message: 'Ese enchufe ya no está' });
		return { loadSaved: id };
	},
	/** «Guardar esta simulación»: what is calculated now (the page's query), with a name. */
	save: async ({ request, locals }) => {
		const form = await request.formData();
		const done = await saveSimulation(
			locals.user!.id,
			String(form.get('nombre') ?? ''),
			String(form.get('query') ?? '')
		);
		if ('problem' in done) return fail(400, { saveProblem: done.problem });
		return { savedId: done.id };
	},
	forget: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		if (Number.isInteger(id)) await deleteSimulation(locals.user!.id, id);
		return { forgotten: true };
	}
};
