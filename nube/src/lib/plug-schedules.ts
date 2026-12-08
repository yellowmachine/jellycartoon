/**
 * When a plug goes on and off by itself (#396), shared by the page and the server: what a schedule
 * is, how it is said («L a V, de 4:00 a 7:00»), and the plug's own jobs that carry it out. The plug
 * keeps them, so they run without Seilide or internet, in its own time zone (set to the family's).
 * Its cron has seconds first and 0 Sunday … 6 Saturday, as tried on a Plug M Gen3 on 2026-11-07.
 */

export interface PlugScheduleInput {
	/** 0 Sunday … 6 Saturday. */
	days: number[];
	/** «HH:MM». */
	start: string;
	end: string;
}

export interface PlugScheduleView extends PlugScheduleInput {
	id: number;
}

/** The plug keeps 20 jobs; each schedule takes two (on and off). */
export const MAX_SCHEDULES = 10;

/** The week as the family reads it, Monday first, with the plug's numbers. */
export const WEEK = [
	{ day: 1, short: 'L', name: 'lunes' },
	{ day: 2, short: 'M', name: 'martes' },
	{ day: 3, short: 'X', name: 'miércoles' },
	{ day: 4, short: 'J', name: 'jueves' },
	{ day: 5, short: 'V', name: 'viernes' },
	{ day: 6, short: 'S', name: 'sábado' },
	{ day: 0, short: 'D', name: 'domingo' }
] as const;

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** A schedule that makes sense, tidied (days once, in order), or why not. */
export function checkSchedule(
	input: PlugScheduleInput
): { ok: PlugScheduleInput } | { problem: string } {
	const days = [...new Set(input.days)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
	if (!days.length) return { problem: 'Elige algún día' };
	if (!TIME.test(input.start) || !TIME.test(input.end)) return { problem: 'Pon las dos horas' };
	if (input.start === input.end) return { problem: 'La hora de apagar tiene que ser otra' };
	days.sort((a, b) => a - b);
	return { ok: { days, start: input.start, end: input.end } };
}

/** «4:00» from «04:00». */
const hourText = (time: string) => time.replace(/^0(\d)/, '$1');

/** The days as said: «Todos los días», «L a V», «S y D», «L, X y V». */
export function daysText(days: number[]) {
	const order = WEEK.filter((w) => days.includes(w.day));
	if (order.length === 7) return 'Todos los días';
	const positions = order.map((w) => WEEK.indexOf(w));
	const inARow = positions.every((p, i) => i === 0 || p === positions[i - 1]! + 1);
	if (order.length >= 3 && inARow) return `${order[0]!.short} a ${order.at(-1)!.short}`;
	const shorts = order.map((w) => w.short);
	return shorts.length === 1 ? shorts[0]! : `${shorts.slice(0, -1).join(', ')} y ${shorts.at(-1)}`;
}

/** «L a V, de 4:00 a 7:00»; ending the next day, says so. */
export function scheduleText(s: PlugScheduleInput) {
	const nextDay = s.end < s.start ? ' del día siguiente' : '';
	return `${daysText(s.days)}, de ${hourText(s.start)} a ${hourText(s.end)}${nextDay}`;
}

/** A job of the plug's: when, on or off, and whether it runs. */
export interface PlugJob {
	timespec: string;
	on: boolean;
	enable: boolean;
}

const cron = (time: string, days: number[]) => {
	const [hour, minute] = time.split(':').map(Number);
	return `0 ${minute} ${hour} * * ${days.join(',')}`;
};

/**
 * The jobs that carry these schedules out: one on and one off each. An off that comes before its
 * on is the next day's. All off while `enable` is false (paused, or heating); with `skipping`
 * (#557, «que no se encienda solo esta tarde»), only the «on» ones, so nothing is left on.
 */
export function jobsFor(
	schedules: PlugScheduleInput[],
	enable: boolean,
	skipping = false,
	/** Through a while on in their place (#741): their «off» too, or it would be cut short. */
	window = false
): PlugJob[] {
	return schedules.flatMap((s) => {
		const offDays = s.end < s.start ? s.days.map((d) => (d + 1) % 7).sort((a, b) => a - b) : s.days;
		return [
			{ timespec: cron(s.start, s.days), on: true, enable: enable && !skipping },
			{ timespec: cron(s.end, offDays), on: false, enable: enable && !(skipping && window) }
		];
	});
}

/** A wall-clock moment: `YYYY-MM-DD` and `HH:MM`, in the family's time. */
export interface WallMoment {
	day: string;
	time: string;
}

/**
 * The plug's cron for one moment of one day (#741): «0 30 1 9 12 *», any weekday. It would come
 * back in a year: Seilide and the satellite take it away when its while ends.
 */
export function onceCron(m: WallMoment) {
	const [, month, day] = m.day.split('-').map(Number);
	const [hour, minute] = m.time.split(':').map(Number);
	return `0 ${minute} ${hour} ${day} ${month} *`;
}

const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const nextDay = (day: string) => {
	const d = new Date(`${day}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + 1);
	return d.toISOString().slice(0, 10);
};
/** At most this many days are looked through: a skip is for a while, not for good. */
export const MAX_SKIP_DAYS = 14;

/**
 * When the schedules switch it on by themselves from `from` (included) to `to` (not), in order
 * (#557): what a skip in that while leaves out.
 */
export function startsBetween(schedules: PlugScheduleInput[], from: WallMoment, to: WallMoment) {
	const found: WallMoment[] = [];
	const a = `${from.day} ${from.time}`;
	const b = `${to.day} ${to.time}`;
	for (let day = from.day, n = 0; day <= to.day && n <= MAX_SKIP_DAYS; day = nextDay(day), n++) {
		const weekday = weekdayOf(day);
		for (const time of [
			...new Set(schedules.filter((s) => s.days.includes(weekday)).map((s) => s.start))
		].sort()) {
			const at = `${day} ${time}`;
			if (at >= a && at < b) found.push({ day, time });
		}
	}
	return found;
}

/** A run of its schedules: on at `from`, off at `to` (the next day, if it ends before it starts). */
export interface ScheduleRun {
	from: WallMoment;
	to: WallMoment;
}

const stamp = (m: WallMoment) => `${m.day} ${m.time}`;
const utcOf = (m: WallMoment) => Date.parse(`${m.day}T${m.time}:00Z`);
/** So many minutes after (or before) a wall moment, as the clock reads. */
export function shiftMoment(m: WallMoment, minutes: number): WallMoment {
	const iso = new Date(utcOf(m) + minutes * 60_000).toISOString();
	return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** Its runs starting from `from` (included) to `to` (not), the soonest first. */
export function runsBetween(
	schedules: PlugScheduleInput[],
	from: WallMoment,
	to: WallMoment
): ScheduleRun[] {
	const found: ScheduleRun[] = [];
	for (let day = from.day, n = 0; day <= to.day && n <= MAX_SKIP_DAYS; day = nextDay(day), n++)
		for (const s of schedules.filter((x) => x.days.includes(weekdayOf(day)))) {
			const run = {
				from: { day, time: s.start },
				to: { day: s.end <= s.start ? nextDay(day) : day, time: s.end }
			};
			if (stamp(run.from) >= stamp(from) && stamp(run.from) < stamp(to)) found.push(run);
		}
	return found.sort((a, b) => (stamp(a.from) < stamp(b.from) ? -1 : 1));
}

/** At most this long a while on in place of its schedules (#741): a night. */
export const MAX_WINDOW_MIN = 24 * 60;

/**
 * How a while on in place of its schedules is asked (#741): from one time to another (`from`,
 * `to`), or its schedule's run of that day moved (`start_by`, `end_by`, minutes: -60 an hour
 * earlier). Without `day`, the next to come.
 */
export interface WindowAsk {
	day?: string;
	from?: string;
	to?: string;
	start_by?: number;
	end_by?: number;
}

/**
 * The while asked, worked out on its schedules: on from `from` to `to`; its skip from `skipFrom`,
 * earlier when a run of its schedules is going on at `from` (or that run switches it on first).
 */
export function windowFor(
	schedules: PlugScheduleInput[],
	ask: WindowAsk,
	now: WallMoment
): { from: WallMoment; to: WallMoment; skipFrom: WallMoment } | { problem: string } {
	const time = /^([01]\d|2[0-3]):[0-5]\d$/;
	let from: WallMoment;
	let to: WallMoment;
	if (ask.from !== undefined || ask.to !== undefined) {
		if (ask.start_by || ask.end_by)
			return { problem: 'o de qué hora a qué hora, o cuánto moverlo: las dos cosas no' };
		// A moment (#742, `p.next_at - 1.hour`) as it is; a time alone, on its day.
		const moment = /^(\d{4}-\d{2}-\d{2}) (([01]\d|2[0-3]):[0-5]\d)$/;
		const fm = ask.from?.match(moment);
		const tm = ask.to?.match(moment);
		const fits = (v: string | undefined, m: RegExpMatchArray | null | undefined) =>
			!!v && (!!m || time.test(v));
		if (!fits(ask.from, fm) || !fits(ask.to, tm))
			return { problem: 'falta de qué hora a qué hora («01:00» y «05:00»)' };
		if (fm) from = { day: fm[1]!, time: fm[2]! };
		else {
			from = { day: ask.day ?? now.day, time: ask.from! };
			// «Esta noche de 1:00 a 5:00», said at 22:00: tomorrow's 1:00.
			if (!ask.day && stamp(from) <= stamp(now)) from = { day: nextDay(now.day), time: ask.from! };
		}
		to = tm
			? { day: tm[1]!, time: tm[2]! }
			: { day: ask.to! > from.time ? from.day : nextDay(from.day), time: ask.to! };
	} else {
		if (!ask.start_by && !ask.end_by)
			return { problem: 'falta de qué hora a qué hora, o cuánto mover su horario' };
		let end = now.day;
		for (let i = 0; i < 8; i++) end = nextDay(end);
		const run = ask.day
			? runsBetween(
					schedules,
					{ day: ask.day, time: '00:00' },
					{ day: nextDay(ask.day), time: '00:00' }
				)[0]
			: runsBetween(schedules, now, { day: end, time: '00:00' }).find(
					(r) => stamp(shiftMoment(r.from, ask.start_by ?? 0)) > stamp(now)
				);
		if (!run)
			return {
				problem: ask.day
					? 'ese día sus horarios no lo encienden'
					: 'sus horarios no lo encienden en la próxima semana'
			};
		from = shiftMoment(run.from, ask.start_by ?? 0);
		to = shiftMoment(run.to, ask.end_by ?? 0);
	}
	if (stamp(to) <= stamp(from)) return { problem: 'así acabaría antes de empezar' };
	if (stamp(from) <= stamp(now)) return { problem: 'esa hora ya ha pasado' };
	const going = runsBetween(schedules, shiftMoment(from, -MAX_WINDOW_MIN), from).filter(
		(r) => stamp(r.to) > stamp(from)
	);
	const skipFrom = going[0]?.from ?? from;
	if ((utcOf(to) - utcOf(skipFrom)) / 60_000 > MAX_WINDOW_MIN)
		return { problem: 'como mucho una noche (24 horas)' };
	return { from, to, skipFrom };
}

/** The next time the schedules switch it on, from `now` (not included), within a week; null, none. */
export function nextStart(schedules: PlugScheduleInput[], now: WallMoment): WallMoment | null {
	let end = now.day;
	for (let i = 0; i < 7; i++) end = nextDay(end);
	return (
		startsBetween(schedules, now, { day: end, time: now.time }).find(
			(m) => `${m.day} ${m.time}` > `${now.day} ${now.time}`
		) ?? null
	);
}

/** Its timespec as the plug gives it back, with its own zeros: «0 05 20 * * 6» is «0 5 20 * * 6». */
export const sameTimespec = (a: string, b: string) =>
	a
		.split(/\s+/)
		.map((f) => f.replace(/^0+(\d)/, '$1'))
		.join(' ') ===
	b
		.split(/\s+/)
		.map((f) => f.replace(/^0+(\d)/, '$1'))
		.join(' ');
