import { BILL_KINDS } from 'comun/bills.ts';
import { inUse, removeOffer, SLOTS, slotName, type Slot } from '#lib/simulation-offers.ts';

/**
 * The pages «Preguntar» may open beside it (#504 phase 3), already filtered: each one by what its
 * own page reads from its address, so what opens is the section as it is. Only these, built here:
 * the AI picks one and its filters, never writes an address.
 */

export const PAGES = {
	gastos_mes: 'Los gastos de un mes (Dinero → Gastos)',
	analisis: 'Dinero → Análisis: los últimos 12 meses, las categorías y las tiendas',
	busqueda: 'Dinero → Búsqueda: gastos por tienda o lo comprado, entre dos días',
	facturas: 'Dinero → Facturas de luz, agua o gas',
	ingresos_mes: 'Los ingresos de un mes (Dinero → Ingresos)',
	agenda: 'La agenda de una semana o de un mes',
	notas: 'Las notas de esta persona, buscadas por palabras',
	viajes: 'Viajes: los planeados y los hechos',
	deseos: 'La lista de deseos de la familia, de una tienda si se dice',
	simulacion:
		'Energía → Simulación: las facturas de luz del último año con su tarifa y con hasta dos ofertas (A y B), aparatos y consumo pasados al valle; Seilide calcula y te devuelve las cifras'
} as const;
export type PageName = keyof typeof PAGES;
export const isPageName = (v: unknown): v is PageName =>
	typeof v === 'string' && Object.hasOwn(PAGES, v);

export interface OpenPage {
	href: string;
	/** What the card says: «Dinero → Análisis, 12 meses». */
	label: string;
}

const isMonth = (v: unknown): v is string =>
	typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const isDay = (v: unknown): v is string =>
	typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
const words = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 100) : '');

function withQuery(path: string, query: Record<string, string | null>) {
	const params = new URLSearchParams();
	for (const [k, v] of Object.entries(query)) if (v) params.set(k, v);
	const search = params.toString();
	return search ? `${path}?${search}` : path;
}

/** An offer's figures as the AI gives them (in open_page, offer_a to offer_d). */
const OFFER_FIELDS = {
	name: 'nombre',
	price: 'precio',
	punta: 'p1',
	llano: 'p2',
	valle: 'p3',
	power_punta: 'pp1',
	power_valle: 'pp2',
	kw_punta: 'kw1',
	kw_valle: 'kw2',
	monthly_fee: 'cuota',
	promo_percent: 'promo',
	promo_months: 'meses'
} as const;

const SIMULATION_KEY = /^(?:[a-d]_\w+|n_\w+|mover|aparato|guardada)$/;

/** An offer as the page's fields under `prefix`; a string, what is missing. */
function offerQuery(offer: unknown, prefix: Slot): [string, string][] | string {
	if (!offer || typeof offer !== 'object') return [];
	const o = offer as Record<string, unknown>;
	const fields: [string, string][] = [];
	for (const [from, to] of Object.entries(OFFER_FIELDS)) {
		const v = o[from];
		if (to === 'nombre') {
			const name = words(v).slice(0, 40);
			if (name) fields.push([`${prefix}${to}`, name]);
		} else if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1000)
			fields.push([`${prefix}${to}`, String(Number(v.toFixed(6)))]);
	}
	const has = (k: string) => fields.some(([key]) => key === `${prefix}${k}`);
	const byPeriods = has('p1') && has('p3');
	if (!byPeriods && !has('precio'))
		return 'Falta el precio de la energía de la oferta (price, o punta, llano y valle).';
	if (!has('pp1')) return 'Falta el precio de la potencia de la oferta (power_punta).';
	if (byPeriods && !has('p2'))
		fields.push([`${prefix}p2`, fields.find(([k]) => k === `${prefix}p1`)![1]]);
	if (!has('pp2')) fields.push([`${prefix}pp2`, fields.find(([k]) => k === `${prefix}pp1`)![1]]);
	fields.push([`${prefix}tipo`, byPeriods ? 'periodos' : 'fijo']);
	const unit = o.power_unit === 'mes' || o.power_unit === 'año' ? o.power_unit : 'dia';
	fields.push([`${prefix}unidad`, unit]);
	return fields.filter(([k]) => !(byPeriods ? k === `${prefix}precio` : /_p[123]$/.test(k)));
}

/**
 * Energía → Simulación as the AI asks for it: on top of what `current` has open (the page beside
 * the panel), each offer given replaces that one, and the valley % and the appliances (plug ids)
 * if given; `remove_offers` (their letters) takes those off, and the one waiting goes in (#669).
 */
function simulationHref(args: Record<string, unknown>, current: string | null): OpenPage | string {
	const kept = new URLSearchParams();
	if (current) {
		const url = new URL(current, 'http://x');
		if (url.pathname.replace(/\/$/, '') === '/enchufes/simulacion')
			for (const [k, v] of url.searchParams) if (SIMULATION_KEY.test(k)) kept.append(k, v);
	}
	const drop = (test: (k: string) => boolean) => {
		for (const k of [...kept.keys()]) if (test(k)) kept.delete(k);
	};
	if (Array.isArray(args.remove_offers))
		for (const letter of args.remove_offers) {
			const prefix = SLOTS.find((p) => p[0] === String(letter).trim().toLowerCase());
			if (!prefix) continue;
			const after = new URLSearchParams(removeOffer(kept.toString(), prefix));
			drop(() => true);
			for (const [k, v] of after) kept.append(k, v);
		}
	for (const prefix of SLOTS) {
		const given = args[`offer_${prefix[0]}`];
		if (given === undefined || given === null) continue;
		const fields = offerQuery(given, prefix);
		if (typeof fields === 'string') return fields;
		drop((k) => k.startsWith(prefix));
		for (const [k, v] of fields) kept.append(k, v);
	}
	if (args.valley_percent !== undefined) {
		const n = Math.round(Number(args.valley_percent));
		drop((k) => k === 'mover');
		if (Number.isFinite(n) && n > 0) kept.set('mover', String(Math.min(n, 100)));
	}
	if (Array.isArray(args.appliances)) {
		drop((k) => k === 'aparato');
		for (const id of args.appliances.slice(0, 30))
			if (typeof id === 'string' && id.trim()) kept.append('aparato', id.trim().slice(0, 80));
	}
	const search = kept.toString();
	const names = SLOTS.filter((p) => inUse(kept, p) || kept.has(`${p}tipo`)).map(
		(p) => kept.get(`${p}nombre`) || slotName(p)
	);
	return {
		href: search ? `/enchufes/simulacion?${search}` : '/enchufes/simulacion',
		label: `Energía → Simulación${names.length ? `, con ${names.join(' y ')}` : ''}`
	};
}

/**
 * A page and its filters as the AI gave them: the address, or what is wrong, in words for it.
 * `current`, the page beside the panel (path and query), for those that build on what is open.
 */
export function openPage(
	name: unknown,
	args: Record<string, unknown>,
	current: string | null = null
): OpenPage | string {
	if (!isPageName(name)) return `No hay ninguna página «${String(name)}».`;
	switch (name) {
		case 'gastos_mes':
			if (!isMonth(args.month)) return 'Falta el mes, AAAA-MM.';
			return { href: withQuery('/gastos', { mes: args.month }), label: `Dinero, ${args.month}` };
		case 'ingresos_mes':
			if (!isMonth(args.month)) return 'Falta el mes, AAAA-MM.';
			return {
				href: withQuery('/gastos/ingresos', { mes: args.month }),
				label: `Ingresos, ${args.month}`
			};
		case 'analisis': {
			const months = [3, 6, 12].includes(Number(args.months)) ? Number(args.months) : 6;
			const fixed = args.without_fixed === true;
			return {
				href: withQuery('/gastos/analisis', {
					meses: months === 6 ? null : String(months),
					fijos: fixed ? 'no' : null
				}),
				label: `Dinero → Análisis, ${months} meses${fixed ? ', sin fijos' : ''}`
			};
		}
		case 'busqueda': {
			const q = words(args.words);
			const from = isDay(args.from_day) ? args.from_day : null;
			const to = isDay(args.to_day) ? args.to_day : null;
			if (!q && !from && !to) return 'Falta qué buscar o entre qué días.';
			const when =
				from && to ? `del ${from} al ${to}` : from ? `desde ${from}` : to ? `hasta ${to}` : '';
			return {
				href: withQuery('/gastos/busqueda', { q, desde: from, hasta: to }),
				label: `Dinero → Búsqueda${q ? ` «${q}»` : ''}${when ? ` ${when}` : ''}`
			};
		}
		case 'facturas': {
			const kind = BILL_KINDS.find((k) => k === args.kind) ?? 'Luz';
			return {
				href: withQuery('/gastos/facturas', { de: kind }),
				label: `Facturas de ${kind.toLowerCase()}`
			};
		}
		case 'agenda': {
			const day = isDay(args.day) ? args.day : null;
			const month = args.month_view === true;
			return {
				href: withQuery('/agenda', { dia: day, vista: month ? 'mes' : null }),
				label: `Agenda, ${month ? 'el mes' : 'la semana'}${day ? ` del ${day}` : ''}`
			};
		}
		case 'notas': {
			const q = words(args.words);
			return { href: withQuery('/notas', { q }), label: q ? `Notas «${q}»` : 'Notas' };
		}
		case 'viajes':
			return { href: '/viajes', label: 'Viajes' };
		case 'deseos': {
			const shop = words(args.shop);
			return {
				href: withQuery('/deseos', { tienda: shop }),
				label: shop ? `Deseos de ${shop}` : 'Deseos'
			};
		}
		case 'simulacion':
			return simulationHref(args, current);
	}
}
