import { periodAt, type PeriodName } from '#lib/kwh-price.ts';
import type { PlugKind } from '#lib/plugs.ts';
import { TIME_ZONE } from '#lib/plug-stats.ts';

/**
 * Each plug's use, learned from what it used hour by hour (plug_energy), to move it in Energía →
 * Simulación: how much a day in each month, by period (punta, llano, valle), and, for one that goes
 * by cycles, how many a week and how long. Three kinds, as each can be moved: a whole cycle (a
 * washing machine: its cycle as it is, to another hour), spread over hours (a water heater: the same
 * kWh in the hours chosen, up to its power) or fixed (a fridge). Valle is the only place to move to
 * for now: the tariffs are by period (#662 brings each hour's price).
 */

export const PLUG_LOADS = {
	ciclo: {
		label: 'Ciclo entero',
		about: 'Se mueve el ciclo completo a otra hora: la lavadora, el lavavajillas, la secadora.'
	},
	repartible: {
		label: 'Se puede repartir',
		about: 'Lo mismo, en las horas que elijas: el termo, el cargador del coche, un radiador.'
	},
	fijo: { label: 'Fijo', about: 'Gasta cuando gasta: la nevera, el router, la tele.' }
} as const;

export type PlugLoad = keyof typeof PLUG_LOADS;

export const isPlugLoad = (value: unknown): value is PlugLoad =>
	typeof value === 'string' && Object.hasOwn(PLUG_LOADS, value);

/** What its kind suggests, until the family says. */
export function defaultLoad(kind: PlugKind): PlugLoad {
	if (kind === 'lavadora') return 'ciclo';
	if (kind === 'termo') return 'repartible';
	return 'fijo';
}

export type PeriodKwh = Record<PeriodName, number>;

export interface HourUse {
	/** The hour's start. */
	at: Date;
	wh: number;
}

export interface Cycles {
	/** On average, a week. */
	perWeek: number;
	/** Each, on average. */
	kwh: number;
	hours: number;
	/** The local hour most start at. */
	usualStart: number;
}

export interface LearnedLoad {
	/** Days from its first hour to its last: what the averages are over. */
	days: number;
	/** kWh a day by period in each month (0 January): null, too few days of it. */
	byMonth: (PeriodKwh | null)[];
	/** Over all its days. */
	overall: PeriodKwh;
	/** Its power, kW: its highest hour. Null, none used. */
	maxKw: number | null;
	cycles: Cycles | null;
}

/** Fewer days than these, still learning: said, and not moved. */
export const LEARN_DAYS = 14;
/** A month with fewer days known goes by the whole average. */
const MONTH_DAYS = 7;
/** An hour above this (and a tenth of its highest) is part of a cycle. */
const CYCLE_WH = 30;
/** Valle on a weekday: 0 to 8. */
export const VALLE_HOURS = 8;

const HOUR = 3_600_000;
const zero = (): PeriodKwh => ({ P1: 0, P2: 0, P3: 0 });

const localFormat = new Intl.DateTimeFormat('en-CA', {
	timeZone: TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	hourCycle: 'h23'
});

function local(at: Date) {
	const p = Object.fromEntries(localFormat.formatToParts(at).map((x) => [x.type, x.value]));
	return { day: `${p.year}-${p.month}-${p.day}`, month: Number(p.month) - 1, hour: Number(p.hour) };
}

/** Each local day from one to the other, both included. */
function* daysFrom(first: string, last: string) {
	for (
		let t = Date.parse(`${first}T12:00:00Z`);
		t <= Date.parse(`${last}T12:00:00Z`);
		t += 24 * HOUR
	)
		yield new Date(t).toISOString().slice(0, 10);
}

/**
 * From its hours, up to `until` (when the plug was last seen: the days after its last use, using
 * nothing, count too). Null, none.
 */
export function learnLoad(hours: HourUse[], until: Date | null = null): LearnedLoad | null {
	const used = hours.filter((h) => h.wh > 0).sort((a, b) => a.at.getTime() - b.at.getTime());
	if (!hours.length) return null;
	const sorted = [...hours].sort((a, b) => a.at.getTime() - b.at.getTime());
	const first = local(sorted[0]!.at).day;
	const lastHour = local(sorted.at(-1)!.at).day;
	const seen = until ? local(until).day : lastHour;
	const last = seen > lastHour ? seen : lastHour;
	const monthDays = Array.from({ length: 12 }, () => 0);
	let days = 0;
	for (const d of daysFrom(first, last)) {
		monthDays[Number(d.slice(5, 7)) - 1]! += 1;
		days += 1;
	}
	const sums = Array.from({ length: 12 }, zero);
	const total = zero();
	for (const h of used) {
		const kwh = h.wh / 1000;
		const p = periodAt(h.at);
		sums[local(h.at).month]![p] += kwh;
		total[p] += kwh;
	}
	const perDay = (s: PeriodKwh, n: number): PeriodKwh => ({
		P1: s.P1 / n,
		P2: s.P2 / n,
		P3: s.P3 / n
	});
	const maxWh = used.length ? Math.max(...used.map((h) => h.wh)) : 0;
	return {
		days,
		byMonth: sums.map((s, m) => (monthDays[m]! >= MONTH_DAYS ? perDay(s, monthDays[m]!) : null)),
		overall: perDay(total, days),
		maxKw: maxWh ? maxWh / 1000 : null,
		cycles: cyclesOf(used, maxWh, days)
	};
}

/** Hours on in a row, one after the other: each, a cycle. */
function cyclesOf(used: HourUse[], maxWh: number, days: number): Cycles | null {
	const on = used.filter((h) => h.wh >= Math.max(CYCLE_WH, maxWh / 10));
	const runs: HourUse[][] = [];
	for (const h of on) {
		const run = runs.at(-1);
		if (run && h.at.getTime() - run.at(-1)!.at.getTime() === HOUR) run.push(h);
		else runs.push([h]);
	}
	if (!runs.length) return null;
	const starts = new Map<number, number>();
	for (const r of runs) {
		const hour = local(r[0]!.at).hour;
		starts.set(hour, (starts.get(hour) ?? 0) + 1);
	}
	return {
		perWeek: (runs.length * 7) / days,
		kwh: runs.reduce((n, r) => n + r.reduce((m, h) => m + h.wh, 0), 0) / 1000 / runs.length,
		hours: runs.reduce((n, r) => n + r.length, 0) / runs.length,
		usualStart: [...starts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0]
	};
}

/** kWh a day by period in a month (0 January): its own, or the whole average. */
export const dailyUse = (l: LearnedLoad, month: number) => l.byMonth[month] ?? l.overall;

/**
 * How much of a day can go to valle: all of a cycle that fits in a night, a spread one up to what
 * its power gives in valle's hours. 0 to 1.
 */
export function movable(l: LearnedLoad, load: PlugLoad) {
	if (load === 'fijo') return 0;
	if (load === 'ciclo') return l.cycles && l.cycles.hours <= VALLE_HOURS ? 1 : 0;
	if (!l.maxKw) return 0;
	const worst = Math.max(
		...l.byMonth.map((m) => (m ? m.P1 + m.P2 : 0)),
		l.overall.P1 + l.overall.P2
	);
	return worst ? Math.min(1, (l.maxKw * VALLE_HOURS) / worst) : 1;
}

/**
 * What moving it to valle takes from punta and llano in a bill's days (both included), by its
 * month's use: the kWh that go to valle.
 */
export function toValley(
	l: LearnedLoad,
	load: PlugLoad,
	period: { periodStart: string; periodEnd: string }
) {
	const share = movable(l, load);
	const out = { P1: 0, P2: 0 };
	if (!share) return out;
	for (const d of daysFrom(period.periodStart, period.periodEnd)) {
		const use = dailyUse(l, Number(d.slice(5, 7)) - 1);
		out.P1 += use.P1 * share;
		out.P2 += use.P2 * share;
	}
	return out;
}

export type Proposal =
	| { kind: 'horario'; days: number[]; start: string; end: string; hours: number }
	| { kind: 'ciclo'; hours: number }
	| null;

const time = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

/**
 * When it would go: a spread one, a plug schedule every day that ends as valle does (8:00), long
 * enough for the month that uses most with a margin; a cycle, not a schedule (cutting the plug
 * stops it halfway), but its delayed start after midnight.
 */
export function proposal(l: LearnedLoad, load: PlugLoad): Proposal {
	if (load === 'ciclo')
		return l.cycles ? { kind: 'ciclo', hours: Math.max(1, Math.round(l.cycles.hours)) } : null;
	if (load !== 'repartible' || !l.maxKw) return null;
	const worst = Math.max(
		...l.byMonth.map((m) => (m ? m.P1 + m.P2 + m.P3 : 0)),
		l.overall.P1 + l.overall.P2 + l.overall.P3
	);
	const hours = Math.min(VALLE_HOURS, Math.max(1, Math.ceil((worst / l.maxKw) * 1.2)));
	return {
		kind: 'horario',
		days: [0, 1, 2, 3, 4, 5, 6],
		start: time(VALLE_HOURS - hours),
		end: time(VALLE_HOURS),
		hours
	};
}

/** Of its use, how much is in valle already: 0 to 1. */
export function inValley(l: LearnedLoad) {
	const all = l.overall.P1 + l.overall.P2 + l.overall.P3;
	return all ? l.overall.P3 / all : 0;
}
