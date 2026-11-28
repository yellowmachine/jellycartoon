/**
 * What last switched a plug on or off, and why: said on its card under its state («Encendido por
 * «Si va a helar, pon el termo» · 6:02»), so that the family knows whether a rule did it. Kept by
 * Seilide when it switches it (a rule, the app, the voice, the pause, the long heat), when its
 * satellite tells what it did alone, and, for a change no one here asked for, guessed from its
 * moment: its schedule, its timer ending, or else by hand (its button, the Shelly app).
 */
import { type PlugScheduleInput } from './plug-schedules.ts';

export type SwitchBy =
	'regla' | 'horario' | 'app' | 'voz' | 'tiempo' | 'pausa' | 'calenton' | 'mano';

export interface SwitchCause {
	on: boolean;
	/** ISO. */
	at: string;
	by: SwitchBy;
	/** A rule's: its id and as it was understood. With `tiempo`, the rule whose while ended. */
	ruleId?: number;
	rule?: string;
	/** Why the rule did it: «hiela esta noche». */
	why?: string;
	/** Who: the person (the app, the voice), or the satellite that did it alone. */
	who?: string;
	/** Back the other way then, by its own timer (ISO). */
	until?: string;
	/** With `tiempo`: what had set the while that ended. */
	after?: SwitchBy;
}

/** What says what did it, before its moment and state are known. */
export type CauseInput = Omit<SwitchCause, 'on' | 'at' | 'until' | 'after'>;

const WEEK_MIN = 7 * 1440;
/** A schedule's job, or a timer, this close to the change: it was that. */
export const NEAR_MIN = 2;

/** A wall-clock moment, in the family's time: 0 Sunday … 6 Saturday, «HH:MM». */
export interface WeekMoment {
	weekday: number;
	time: string;
}

const minuteOfWeek = (weekday: number, time: string) => {
	const [h, m] = time.split(':').map(Number);
	return weekday * 1440 + h! * 60 + m!;
};

/**
 * Whether a schedule switches it that way near then (±NEAR_MIN): its «on» at its start, its «off»
 * at its end, the next day if it ends before it starts.
 */
export function scheduledNear(schedules: PlugScheduleInput[], on: boolean, at: WeekMoment) {
	const now = minuteOfWeek(at.weekday, at.time);
	return schedules.some((s) => {
		const time = on ? s.start : s.end;
		const days = !on && s.end < s.start ? s.days.map((d) => (d + 1) % 7) : s.days;
		return days.some((d) => {
			const gap = Math.abs(minuteOfWeek(d, time) - now) % WEEK_MIN;
			return Math.min(gap, WEEK_MIN - gap) <= NEAR_MIN;
		});
	});
}

/**
 * A change no one in Seilide asked for, by its moment: its timer ending (the plug's own, or the
 * end of a while Seilide set), one of its schedules, or else by hand.
 */
export function guessCause(input: {
	on: boolean;
	at: Date;
	/** When its timer was to switch it back (ms); null, none. */
	timerUntil: number | null;
	previous: SwitchCause | null;
	scheduled: boolean;
}): SwitchCause {
	const at = input.at.toISOString();
	const near = (ms: number) => Math.abs(ms - input.at.getTime()) <= NEAR_MIN * 60_000;
	const prev = input.previous;
	const endsWhile =
		prev && prev.on !== input.on && prev.until && near(new Date(prev.until).getTime());
	if ((input.timerUntil !== null && near(input.timerUntil)) || endsWhile) {
		const by = prev && prev.on !== input.on ? prev.by : undefined;
		return {
			on: input.on,
			at,
			by: 'tiempo',
			...(by && by !== 'tiempo' ? { after: by } : {}),
			...(prev?.rule && prev.on !== input.on ? { ruleId: prev.ruleId, rule: prev.rule } : {})
		};
	}
	return { on: input.on, at, by: input.scheduled ? 'horario' : 'mano' };
}

/** What was stored, if it is one: anything else, nothing. */
export function causeOf(value: unknown): SwitchCause | null {
	if (!value || typeof value !== 'object') return null;
	const c = value as SwitchCause;
	return typeof c.on === 'boolean' && typeof c.at === 'string' && typeof c.by === 'string'
		? c
		: null;
}

const TIME_ZONE = 'Europe/Madrid';
const hour = new Intl.DateTimeFormat('es', {
	hour: 'numeric',
	minute: '2-digit',
	timeZone: TIME_ZONE
});
const day = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });
const date = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: TIME_ZONE });

/** «6:02», «ayer 6:02», «25 nov 6:02». */
export function whenText(at: Date, now: Date) {
	const today = day.format(now);
	const yesterday = day.format(new Date(now.getTime() - 86_400_000));
	const d = day.format(at);
	const prefix = d === today ? '' : d === yesterday ? 'ayer ' : `${date.format(at)} `;
	return `${prefix}${hour.format(at)}`;
}

const by: Record<Exclude<SwitchBy, 'regla' | 'tiempo'>, string> = {
	horario: 'por su horario',
	app: 'desde Seilide',
	voz: 'por voz',
	pausa: 'por la pausa',
	calenton: 'para calentar largo tras la pausa',
	mano: 'a mano o desde la app de Shelly'
};

const afterText: Partial<Record<SwitchBy, string>> = {
	app: 'puesto desde Seilide',
	voz: 'puesto por voz',
	calenton: 'del calentón',
	mano: 'puesto a mano'
};

/**
 * Its card's line, if what is kept says how it is now; null if not (a change it did not hear, as
 * without connection): better nothing than something wrong. `why`, a rule's reason, apart.
 */
export function causeText(
	c: SwitchCause | null,
	output: boolean | null,
	now = new Date()
): { text: string; why: string | null } | null {
	if (!c || output === null || c.on !== output) return null;
	const verb = c.on ? 'Encendido' : 'Apagado';
	let what: string;
	if (c.by === 'regla') what = `por «${c.rule ?? 'una regla'}»`;
	else if (c.by === 'tiempo')
		what = c.rule
			? `al acabar el rato de «${c.rule}»`
			: `al acabar su rato${c.after && afterText[c.after] ? ` ${afterText[c.after]}` : ''}`;
	else what = by[c.by];
	const who =
		c.who && c.by !== 'mano' ? (c.by === 'regla' ? ` (lo hizo «${c.who}»)` : ` (${c.who})`) : '';
	const until =
		c.until && new Date(c.until) > now ? `, hasta las ${hour.format(new Date(c.until))}` : '';
	return {
		text: `${verb} ${what}${who} · ${whenText(new Date(c.at), now)}${until}`,
		why: c.by === 'regla' && c.why ? c.why : null
	};
}
