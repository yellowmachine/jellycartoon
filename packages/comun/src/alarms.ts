/**
 * Alarms and timers (#241), shared by the server and the Agenda's page: what one is, what a page
 * sends to set one, and how its days are said. Times and days «on the wall», as the Agenda's.
 */
import { isDay, isTime, WEEKDAYS } from 'comun/agenda.ts';
import { timeLabel } from 'comun/timer-names.ts';

export const MAX_ALARM_LABEL = 80;
/** «Posponer»: in so many minutes if not said, at most `MAX_SNOOZE_MIN`. */
export const SNOOZE_MIN = 10;
export const MAX_SNOOZE_MIN = 60;
/** Most days skipped or unskipped at once: a long holiday. */
export const MAX_SKIP_DAYS = 92;
/** A timer: a minute to a day. */
export const TIMER_MINUTES = { min: 1, max: 24 * 60 };

export type AlarmKind = 'temporizador' | 'alarma' | 'preparado';

/**
 * Where one sounds: the whole house (Snapcast), or a voice satellite, by its id (#223); or only
 * the phones of whom it is for (`movil`, a notice): a timer said to the cloud (#253).
 */
export type AlarmPlace = 'casa' | 'movil' | `satelite:${string}`;

export const isAlarmPlace = (value: unknown): value is AlarmPlace =>
	value === 'casa' ||
	value === 'movil' ||
	(typeof value === 'string' && /^satelite:[\w-]{1,100}$/.test(value));

/**
 * An alarm that wakes with music (#703): a song of the house's and the rest of its album after it,
 * found by its name when it was set; `title`, to say it («Titles, de Vangelis»).
 */
export interface AlarmMusic {
	trackIds: number[];
	title: string;
	/**
	 * Whose songs (#762): `musica`, the family's music house (the one that plays in some satellites'
	 * rooms); none, the house's.
	 */
	house?: 'musica';
}

/** One of the house's songs to pick for it in Agenda (#703); `then`, the rest of its album. */
export interface AlarmSong {
	id: number;
	title: string;
	artist: string;
	album: string;
	then: number[];
}

/** What an alarm keeps of a song picked: it and its album after it, and how it is called. */
export const songMusic = (s: AlarmSong): AlarmMusic => ({
	trackIds: [s.id, ...s.then].slice(0, 500),
	title: `${s.title}${s.artist ? `, de ${s.artist}` : ''}`
});

export const isAlarmMusic = (v: unknown): v is AlarmMusic => {
	const m = v as AlarmMusic | null;
	return (
		typeof m === 'object' &&
		m !== null &&
		Array.isArray(m.trackIds) &&
		m.trackIds.length > 0 &&
		m.trackIds.length <= 500 &&
		m.trackIds.every((t) => Number.isInteger(t)) &&
		typeof m.title === 'string' &&
		m.title.length <= 300 &&
		(m.house === undefined || m.house === 'musica')
	);
};

/** What a page sends: a timer of some minutes, or an alarm at a time on some weekdays (none, once). */
export type AlarmInput = { label: string; people: string[]; place: AlarmPlace } & (
	| { kind: 'temporizador'; minutes: number }
	| {
			kind: 'alarma';
			time: string;
			day: string;
			days: number[];
			music?: AlarmMusic | null;
			/** With a «buenos días» (#705). */
			briefing?: boolean;
	  }
);

/** As the Agenda shows it. */
export interface Alarm {
	id: number;
	label: string;
	kind: AlarmKind;
	/** A timer's end (ms). */
	endsAt: number | null;
	/** A prepared one's: how long, and what it waits for. */
	seconds: number | null;
	trigger: string | null;
	place: AlarmPlace;
	/** An alarm's: its time, first day and weekdays (0 Monday; none, once). */
	time: string | null;
	day: string | null;
	days: number[];
	paused: boolean;
	/** When it rings next (ms); null, not again. */
	nextAt: number | null;
	ringingSince: number | null;
	doneAt: number | null;
	people: string[];
	by: string | null;
	/** Wakes with this music (#703); none, it rings. */
	music?: AlarmMusic | null;
	/** Says «buenos días» when stopped, or at its time if it only rings (#705). */
	briefing?: boolean;
}

const text = (value: unknown, max: number) =>
	typeof value === 'string' ? value.trim().slice(0, max) : '';

/** From a page, only if well formed; a name made up if it has none («5 minutos»). */
export function parseAlarmInput(value: unknown): AlarmInput | null {
	if (!value || typeof value !== 'object') return null;
	const v = value as Record<string, unknown>;
	const people = Array.isArray(v.people)
		? [...new Set(v.people.filter((p): p is string => typeof p === 'string'))]
		: [];
	const label = text(v.label, MAX_ALARM_LABEL);
	const place = isAlarmPlace(v.place) ? v.place : 'casa';
	if (v.kind === 'temporizador') {
		const minutes = Math.round(Number(v.minutes));
		if (!(minutes >= TIMER_MINUTES.min && minutes <= TIMER_MINUTES.max)) return null;
		return {
			kind: 'temporizador',
			minutes,
			label: label || timeLabel(minutes * 60),
			people,
			place
		};
	}
	if (v.kind === 'alarma') {
		if (!isTime(v.time) || !isDay(v.day)) return null;
		const days = Array.isArray(v.days)
			? [
					...new Set(v.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))
				].sort()
			: [];
		return {
			kind: 'alarma',
			time: v.time,
			day: v.day,
			days,
			label:
				label ||
				(isAlarmMusic(v.music)
					? v.music.title.slice(0, MAX_ALARM_LABEL)
					: `Alarma de las ${v.time}`),
			people,
			place,
			...(isAlarmMusic(v.music) ? { music: v.music } : {}),
			...(v.briefing === true ? { briefing: true } : {})
		};
	}
	return null;
}

/** «Todos los días», «De lunes a viernes», «L, X, V»; empty, once. */
export function daysName(days: number[]) {
	const key = [...days].sort().join('');
	if (key === '0123456') return 'Todos los días';
	if (key === '01234') return 'De lunes a viernes';
	if (key === '56') return 'Fines de semana';
	return days.map((d) => WEEKDAYS[d]).join(', ');
}

/** Rings today (an alarm), or counts down now (a timer): the «Hoy» list's. */
export function ringsToday(alarm: Alarm, now = new Date()) {
	if (alarm.ringingSince) return true;
	if (alarm.kind === 'temporizador') return alarm.endsAt !== null;
	if (alarm.paused || alarm.nextAt === null) return false;
	const end = new Date(now);
	end.setHours(24, 0, 0, 0);
	return alarm.nextAt < end.getTime();
}
