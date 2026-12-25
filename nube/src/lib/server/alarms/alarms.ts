import { and, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { addDays, fromRrule, localDay, localTime, toRrule, weekday } from 'comun/agenda.ts';
import { describeTimers, sameLabel, timeLabel } from 'comun/timer-names.ts';
import {
	daysName,
	MAX_SKIP_DAYS,
	type Alarm,
	type AlarmInput,
	type AlarmPlace
} from 'comun/alarms.ts';
import {
	alarm,
	alarmPerson,
	familyPerson,
	musicHouse as musicHouseTable,
	voiceSatellite
} from '#lib/server/db/schema.ts';
import type { AnyDb } from '#lib/server/family-scope.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { familyHasHouse, houseAsleep, tellHouse } from '#lib/server/house.ts';
import { familySatellites, snapclientIdOf, snapserverOf } from '#lib/server/satellites.ts';

/**
 * The music house (#762), loaded only when one plays through it: it reaches the family's secrets,
 * which the tests of alarms do not load.
 */
const musicHouse = () => import('#lib/server/music-house.ts');

/** Whether the music house plays in this satellite's room (#762): its snapserver is the house's. */
async function musicHouseRoom(k: Kitchen, satelliteId: string) {
	return k.run(async (tx) => {
		const [home] = await tx
			.select({ snapserver: musicHouseTable.snapserver })
			.from(musicHouseTable);
		if (!home) return false;
		const [satellite] = await tx
			.select({ snapserver: voiceSatellite.snapserver })
			.from(voiceSatellite)
			.where(eq(voiceSatellite.id, satelliteId));
		return satellite?.snapserver === home.snapserver;
	});
}
import { tell } from '#lib/server/inbox.ts';
import { toldOf } from '#lib/server/agenda/agenda.ts';
import { nextRing } from './next.ts';

/**
 * The family's alarms (#253; jellycartoon's #241): set in the Agenda or by the house's voice, for
 * the house or for some people. The cloud keeps their time; when it comes, it tells the house
 * (/api/v1/avisos), which rings them where they are to sound («din-don» and its name, again and
 * again) until someone stops them, there or here; and the phones of whom it is for (Web Push), or
 * of the whole family if it is the house's.
 * The timers said to the cloud (Hablar, the road mode) are rows here too, rung once at their end:
 * on the phones of who set them (`movil`), or in the house if they said so. The house's own (its
 * satellites'), there; those of the satellites Seilide serves (#296), here, rung by this clock and
 * heard by them (`ringingFor`), never through the house.
 */

/** A phone's notice of one ringing, no use after this: the house stops sounding by then. */
const RING_MAX_MS = 3 * 60_000;
/**
 * Over this long, what is over is forgotten; told to the voice until then: a day's worth, so that
 * «¿tengo algo en el congelador?» hours later knows the beer's timer rang (2026-11-02).
 */
const KEEP_DONE_MS = 12 * 3600_000;
/** What the AI may still call one with no name: as if it had none (as the house's). */
const DEFAULT_LABEL = 'temporizador';

const listeners = new Map<string, Set<() => void>>();

/** The family's open Agendas and banners, told on every change. */
export function watchAlarms(familyId: string, listener: () => void) {
	const set = listeners.get(familyId) ?? new Set();
	set.add(listener);
	listeners.set(familyId, set);
	return () => void set.delete(listener);
}

function changed(familyId: string) {
	for (const listener of listeners.get(familyId) ?? []) listener();
}

const ms = (date: Date | null) => date?.getTime() ?? null;

type Row = typeof alarm.$inferSelect;

/** Who each is for: the family's people (agenda.ts). */
async function peopleOf(tx: AnyDb, ids: number[]) {
	const rows = ids.length
		? await tx.select().from(alarmPerson).where(inArray(alarmPerson.alarmId, ids))
		: [];
	return (id: number) => rows.filter((p) => p.alarmId === id).map((p) => String(p.personId));
}

/** The house's and those of `personId` (null: only the house's, as a satellite sees them). */
const visibleTo = (people: string[], personId: string | null) =>
	!people.length || (personId !== null && people.includes(personId));

function asAlarm(r: Row, people: string[]): Alarm {
	const repeat = fromRrule(r.repeat);
	return {
		id: r.id,
		label: r.label,
		kind: r.kind,
		endsAt: r.kind === 'temporizador' ? ms(r.nextAt) : null,
		seconds: null,
		trigger: null,
		place: r.place as AlarmPlace,
		time: r.time.slice(0, 5),
		day: r.startDay,
		days: repeat.every === 'semana' ? repeat.days : [],
		paused: r.paused,
		nextAt: ms(r.nextAt),
		ringingSince: ms(r.ringingSince),
		doneAt: ms(r.doneAt),
		people,
		by: r.userId,
		music: r.action === 'musica' ? r.music : null,
		briefing: r.briefing
	};
}

/**
 * The house's and those of this person (`personId`, agenda.ts). Not those over (rung and stopped,
 * not coming again): kept a while only for the voice (`describeAlarms`).
 */
export function listAlarms(k: Kitchen, personId: string | null): Promise<Alarm[]> {
	return k.run(async (tx) => {
		const rows = await tx.select().from(alarm).orderBy(alarm.nextAt, alarm.id);
		const of = await peopleOf(
			tx,
			rows.map((r) => r.id)
		);
		return rows
			.filter((r) => !r.doneAt && visibleTo(of(r.id), personId))
			.map((r) => asAlarm(r, of(r.id)));
	});
}

/**
 * The alarms this person sees that will sound within `withinMs` (the banner's «en 4:12», with
 * «Esta vez no»): not the timers, which count in their own places, nor those that only stop the
 * music. Paused or ringing ones, left out.
 */
export function soonAlarms(k: Kitchen, personId: string | null, withinMs: number) {
	return k.run(async (tx) => {
		const rows = await tx
			.select()
			.from(alarm)
			.where(
				and(
					eq(alarm.kind, 'alarma'),
					eq(alarm.paused, false),
					sql`${alarm.ringingSince} is null`,
					sql`${alarm.action} <> 'parar_musica'`,
					lte(alarm.nextAt, new Date(Date.now() + withinMs))
				)
			)
			.orderBy(alarm.nextAt, alarm.id);
		const of = await peopleOf(
			tx,
			rows.map((r) => r.id)
		);
		return rows
			.filter((r) => !r.doneAt && visibleTo(of(r.id), personId))
			.map((r) => asAlarm(r, of(r.id)));
	});
}

/** Whether this person (null: the house) sees it, to change it: the house's, or theirs. */
export async function canTouch(k: Kitchen, id: number, personId: string | null) {
	return k.run(async (tx) => {
		const [row] = await tx.select({ id: alarm.id }).from(alarm).where(eq(alarm.id, id));
		if (!row) return false;
		return visibleTo((await peopleOf(tx, [id]))(id), personId);
	});
}

/** Only the family's people: an id that is not, left out. */
async function realPeople(tx: AnyDb, people: string[]) {
	const ids = people.map(Number).filter(Number.isInteger);
	if (!ids.length) return [];
	const rows = await tx
		.select({ id: familyPerson.id })
		.from(familyPerson)
		.where(inArray(familyPerson.id, ids));
	return rows.map((r) => r.id);
}

/** One for `people` (none, the house's), by the kitchen's person, from the Agenda or by voice. */
export async function addAlarm(k: Kitchen, input: Extract<AlarmInput, { kind: 'alarma' }>) {
	const repeat = input.days.length ? toRrule({ every: 'semana', days: input.days }) : null;
	const times = { time: input.time, startDay: input.day, repeat, skipDays: [] };
	const id = await k.run(async (tx) => {
		const [row] = await tx
			.insert(alarm)
			.values({
				familyId: k.familyId,
				label: input.label,
				place: input.place,
				userId: k.userId,
				...(input.music ? { action: 'musica' as const, music: input.music } : {}),
				briefing: input.briefing === true,
				...times,
				nextAt: nextRing(times)
			})
			.returning({ id: alarm.id });
		const people = await realPeople(tx, input.people);
		if (people.length)
			await tx
				.insert(alarmPerson)
				.values(people.map((personId) => ({ familyId: k.familyId, alarmId: row!.id, personId })));
		return row!.id;
	});
	console.info(`[avisos] Nueva: «${input.label}»`, { familyId: k.familyId, id });
	changed(k.familyId);
	return id;
}

export async function deleteAlarm(k: Kitchen, id: number) {
	const [gone] = await k.run((tx) =>
		tx.delete(alarm).where(eq(alarm.id, id)).returning({ ringing: alarm.ringingSince })
	);
	if (gone?.ringing) void quietAtHouse(k.familyId, id);
	changed(k.familyId);
}

/** Over now: not ringing, not coming again; kept a while for the voice («se quitó hace 2 min»). */
const quiet = {
	ringingSince: null,
	doneAt: sql`case when ${alarm.nextAt} is null then now() else ${alarm.doneAt} end`
};

/**
 * When each was stopped while ringing, for «posponer» (`snoozeAlarm`): saying «Alexa» stops it
 * before the order arrives. Only in memory: after a restart, nothing to put off.
 */
const stoppedAt = new Map<number, number>();
/** How long after stopping it may still be put off. */
const SNOOZE_AFTER_MS = 10 * 60_000;

const justStopped = (id: number) => Date.now() - (stoppedAt.get(id) ?? 0) < SNOOZE_AFTER_MS;

/**
 * Its «buenos días» (#705), once stopped. Stopped by a wake word, a moment later: «Alexa, pospón»
 * stops it before the order comes, and putting it off takes it back (`snoozeAlarm`).
 */
const BRIEFING_WAIT_MS = 15_000;
const briefingSoon = new Map<number, ReturnType<typeof setTimeout>>();

function briefingAfter(k: Kitchen, id: number, waitMs: number) {
	clearTimeout(briefingSoon.get(id));
	briefingSoon.set(
		id,
		setTimeout(() => {
			briefingSoon.delete(id);
			void (async () => {
				const row = await rowOf(k, id);
				if (!row?.briefing || row.ringingSince) return;
				const people = await k.run(async (tx) => (await peopleOf(tx, [id]))(id));
				// Loaded here: it reaches the family's AI key, which the tests of alarms do not load.
				const { goodMorning } = await import('./briefing.ts');
				await goodMorning(k, { id, label: row.label, place: row.place, people });
			})().catch((error) => console.warn('[avisos] Buenos días', { id, error: String(error) }));
		}, waitMs)
	);
}

/**
 * «Parar»: the one ringing is quiet; one that does not come again is over. From here (the Agenda,
 * the banner, the voice), the house is told to stop sounding it; from the house, it already has.
 * Its «buenos días» is said then, unless `briefing` is false.
 */
export async function stopAlarm(
	k: Kitchen,
	id: number,
	{ fromHouse = false, briefing = true } = {}
) {
	stoppedAt.set(id, Date.now());
	const [row] = await k.run((tx) =>
		tx
			.update(alarm)
			.set(quiet)
			.where(and(eq(alarm.id, id), isNotNull(alarm.ringingSince)))
			.returning({ id: alarm.id, briefing: alarm.briefing })
	);
	if (row && !fromHouse) void quietAtHouse(k.familyId, id);
	if (row?.briefing && briefing) briefingAfter(k, id, 0);
	changed(k.familyId);
}

/**
 * Ringing with music through the music house (#762), by the satellite where it plays: stopped
 * there, not in the house. In memory: after a restart, the house is told, and the music house's
 * wake-up ends by itself.
 */
const byMusicHouse = new Map<number, string>();

/**
 * Ringing where no house plays it (#762): off, without its tunnel, its music gone, no satellite to
 * call the music house. The satellites there say it themselves then (`ringingFor`), as one with no
 * music: never an alarm that sounds nowhere. In memory, as long as it rings.
 */
const unplayed = new Set<number>();

/** The house stops sounding it: stopped here, or gone. */
async function quietAtHouse(familyId: string, id: number) {
	unplayed.delete(id);
	const satelliteId = byMusicHouse.get(id);
	if (satelliteId) {
		byMusicHouse.delete(id);
		await musicHouse()
			.then(({ tellMusicHouse }) =>
				tellMusicHouse(familyId, '/avisos/parar', { body: { id }, satelliteId })
			)
			.catch((error) => {
				if (!houseAsleep(error))
					console.warn('[avisos] La casa de música no se enteró de que se ha parado', {
						id,
						error: String(error)
					});
			});
		return;
	}
	await tellHouse(familyId, '/avisos/parar', { id }).catch((error) => {
		if (!houseAsleep(error))
			console.warn('[avisos] La casa no se enteró de que se ha parado', {
				id,
				error: String(error)
			});
	});
}

/**
 * The days from `from` to `to` (both in) on which it would ring, today or later: by its weekdays
 * if it repeats. Null if the range is not one.
 */
function ringDays(row: Row, from: string, to: string): string[] | null {
	const today = localDay();
	if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from)
		return null;
	const repeat = fromRrule(row.repeat);
	const days: string[] = [];
	for (let day = from < today ? today : from; day <= to; day = addDays(day, 1)) {
		if (days.length >= MAX_SKIP_DAYS) return null;
		if (repeat.every !== 'semana' || repeat.days.includes(weekday(day))) days.push(day);
	}
	return days;
}

/** Saves the days skipped, the past ones forgotten, and when it rings next. */
async function setSkipDays(k: Kitchen, row: Row, skipDays: string[]) {
	const today = localDay();
	const kept = [...new Set(skipDays)].filter((day) => day >= today).sort();
	// One that does not repeat, its day skipped: never (the Agenda's repetitions skip only theirs).
	const onceSkipped = !row.repeat && kept.includes(row.startDay);
	const nextAt = onceSkipped
		? null
		: row.paused
			? row.nextAt
			: nextRing({ ...row, skipDays: kept });
	// Its last time skipped (one that does not repeat): over, as if it had rung; and back again
	// («al final sí»), not over.
	const doneAt = nextAt ? null : !row.paused && row.nextAt ? new Date() : row.doneAt;
	await k.run((tx) =>
		tx.update(alarm).set({ skipDays: kept, nextAt, doneAt }).where(eq(alarm.id, row.id))
	);
	changed(k.familyId);
}

const rowOf = async (k: Kitchen, id: number) =>
	(await k.run((tx) => tx.select().from(alarm).where(eq(alarm.id, id))))[0];

/**
 * «Esta vez no»: its next day passed by; or, with `from` (and `to`, else only that day), those days
 * («el jueves no», «del 1 al 15 de agosto no»). The days skipped, or null if none can be.
 */
export async function skipAlarm(k: Kitchen, id: number, from?: string, to?: string) {
	const row = await rowOf(k, id);
	if (!row) return null;
	const days = from ? ringDays(row, from, to || from) : row.nextAt ? [localDay(row.nextAt)] : [];
	if (!days?.length) return null;
	await setSkipDays(k, row, [...row.skipDays, ...days]);
	return days;
}

/** «Al final mañana sí»: those days ring again. The days it was skipping among them. */
export async function unskipAlarm(k: Kitchen, id: number, from: string, to?: string) {
	const row = await rowOf(k, id);
	if (!row) return null;
	const days = ringDays(row, from, to || from);
	if (!days) return null;
	const back = row.skipDays.filter((day) => days.includes(day));
	await setSkipDays(
		k,
		row,
		row.skipDays.filter((day) => !back.includes(day))
	);
	return back;
}

/**
 * Its time, its weekdays (empty, once), its day if once, or its name, without taking it away
 * («cámbiala a las 6:30», «quítale el sábado»). What is not given stays. How it is now, in words;
 * null if it is not there.
 */
export async function editAlarm(
	k: Kitchen,
	id: number,
	changes: { time?: string; days?: number[]; day?: string; label?: string }
) {
	const row = await rowOf(k, id);
	if (!row) return null;
	const repeat =
		changes.days === undefined
			? row.repeat
			: changes.days.length
				? toRrule({ every: 'semana', days: changes.days })
				: null;
	const time = changes.time ?? row.time.slice(0, 5);
	// Once: the day said, its own if still to come, else today if its time has not passed, or tomorrow.
	const today = localDay();
	const startDay = repeat
		? row.startDay
		: (changes.day ??
			(row.startDay > today ? row.startDay : time > localTime() ? today : addDays(today, 1)));
	const times = { time, startDay, repeat, skipDays: row.skipDays };
	const values = {
		...times,
		label: changes.label ?? row.label,
		nextAt: row.paused ? row.nextAt : nextRing(times),
		// Changed to come again: not over any more.
		doneAt: null
	};
	await k.run((tx) => tx.update(alarm).set(values).where(eq(alarm.id, id)));
	console.info(`[avisos] Cambiada: «${values.label}»`, { id, ...changes });
	changed(k.familyId);
	const days = fromRrule(repeat);
	return `«${values.label}», a las ${time}, ${days.every === 'semana' ? daysName(days.days).toLowerCase() : 'una vez'}, ${row.paused ? 'pausada' : values.nextAt ? `la próxima ${whenSaid(values.nextAt)}` : 'no vuelve a sonar'}`;
}

/**
 * «Posponer»: the one ringing, or stopped a moment ago, rings again in `minutes`; its repetitions
 * stay as they were (after that ring, its next day). When, or null if it was not ringing.
 */
export async function snoozeAlarm(k: Kitchen, id: number, minutes: number) {
	const row = await rowOf(k, id);
	if (!row || (!row.ringingSince && !justStopped(id))) return null;
	const at = new Date(Date.now() + minutes * 60_000);
	await k.run((tx) =>
		tx
			.update(alarm)
			.set({ ringingSince: null, nextAt: at, doneAt: null, paused: false })
			.where(eq(alarm.id, id))
	);
	if (row.ringingSince) void quietAtHouse(k.familyId, id);
	stoppedAt.delete(id);
	// Put off, not up yet: its «buenos días» when it is stopped next time.
	clearTimeout(briefingSoon.get(id));
	briefingSoon.delete(id);
	console.info(`[avisos] Pospuesta ${minutes} min: «${row.label}»`, { id });
	changed(k.familyId);
	return at;
}

/** Kept, but not ringing; on again, from its next time after now. */
export async function setPaused(k: Kitchen, id: number, paused: boolean) {
	const row = await rowOf(k, id);
	if (!row) return;
	const nextAt = paused ? row.nextAt : nextRing(row);
	await k.run((tx) => tx.update(alarm).set({ paused, nextAt }).where(eq(alarm.id, id)));
	changed(k.familyId);
}

// ——— For the house's voice ———

/** «hoy a las 07:30», «mañana a las 07:30», «el 2026-10-30 a las 07:30». */
function whenSaid(at: Date) {
	const day = localDay(at);
	const today = localDay();
	const name = day === today ? 'hoy' : day === addDays(today, 1) ? 'mañana' : `el ${day}`;
	return `${name} a las ${localTime(at)}`;
}

/** «toda la casa», «el satélite Salón». */
export function placeName(place: string, satellites: { id: string; name: string }[]) {
	if (place === 'casa') return 'toda la casa';
	if (place === 'movil') return 'el móvil';
	const id = place.slice('satelite:'.length);
	return `el satélite ${satellites.find((s) => s.id === id)?.name ?? '(ya no está)'}`;
}

/**
 * For the house's voice, with each order: the alarms it may see (the house's and, from a phone,
 * its person's), with their id to change them, and where they sound (the family's satellites).
 */
export async function describeAlarms(k: Kitchen, personId: string | null) {
	const satellites = await familySatellites(k.familyId);
	const rows = await k.run(async (tx) => {
		const rows = await tx.select().from(alarm);
		const of = await peopleOf(
			tx,
			rows.map((r) => r.id)
		);
		return rows
			.filter((r) => r.kind === 'alarma' && !r.doneAt && visibleTo(of(r.id), personId))
			.map((r) => ({ ...r, people: of(r.id) }));
	});
	return rows.map((r) => {
		const days = fromRrule(r.repeat);
		const repeat = days.every === 'semana' ? daysName(days.days).toLowerCase() : 'una vez';
		const next = r.paused ? 'pausada' : r.nextAt ? `la próxima ${whenSaid(r.nextAt)}` : 'ya sonó';
		const who = r.people.length ? 'de una persona' : 'de la casa';
		const skipped = r.skipDays.filter((day) => day >= localDay());
		const skips = skipped.length
			? `; no suena ${skipped.length > 6 ? `${skipped.length} días, del ${skipped[0]} al ${skipped.at(-1)}` : skipped.join(', ')}`
			: '';
		return `[alarma ${r.id}] ${r.label}: a las ${r.time.slice(0, 5)}, ${repeat}, ${next}${skips}; ${who}; suena en ${placeName(r.place, satellites)}${r.ringingSince ? '; está sonando' : justStopped(r.id) ? '; acaba de sonar y la han parado (se puede posponer)' : ''}`;
	});
}

// ——— Timers said to the cloud ———

/** This person's timers: counting, ringing, or over a while ago. */
async function timersOf(k: Kitchen, personId: string | null) {
	return k.run(async (tx) => {
		const rows = await tx.select().from(alarm).where(eq(alarm.kind, 'temporizador'));
		const of = await peopleOf(
			tx,
			rows.map((r) => r.id)
		);
		return rows.filter((r) => visibleTo(of(r.id), personId) && of(r.id).length);
	});
}

/**
 * The name it goes by, as the house's (its alarms.ts): without one, its time («5 minutos»), and
 * «5 minutos (2)» if that one is taken; with one, as said, so that saying it again starts it over.
 */
function nameFor(rows: Row[], label: string, seconds: number) {
	label = label.trim();
	if (label && !sameLabel(label, DEFAULT_LABEL)) return label;
	const base = timeLabel(seconds);
	const taken = (name: string) => rows.some((r) => !r.doneAt && sameLabel(r.label, name));
	let name = base;
	for (let n = 2; taken(name); n++) name = `${base} (${n})`;
	return name;
}

/**
 * «Avísame en 10 minutos para la pasta», said to the cloud: rings once at its end, for who said it,
 * on their phones (`movil`) or in the house. One with the same name starts over. Its name.
 */
export async function startTimer(
	k: Kitchen,
	personId: string,
	{ label, seconds, place }: { label: string; seconds: number; place: AlarmPlace }
) {
	const rows = await timersOf(k, personId);
	const name = nameFor(rows, label, seconds);
	const same = rows.filter((r) => !r.doneAt && sameLabel(r.label, name));
	const end = new Date(Date.now() + seconds * 1000);
	await k.run(async (tx) => {
		if (same.length)
			await tx.delete(alarm).where(
				inArray(
					alarm.id,
					same.map((r) => r.id)
				)
			);
		const [row] = await tx
			.insert(alarm)
			.values({
				familyId: k.familyId,
				kind: 'temporizador',
				label: name,
				place,
				userId: k.userId,
				// To the second: its end, to tell rung from taken away (`describeTimersOf`).
				time: `${localTime(end)}:${String(end.getSeconds()).padStart(2, '0')}`,
				startDay: localDay(end),
				nextAt: end
			})
			.returning({ id: alarm.id });
		await tx
			.insert(alarmPerson)
			.values({ familyId: k.familyId, alarmId: row!.id, personId: Number(personId) });
	});
	if (same.some((r) => r.ringingSince)) void quietAtHouse(k.familyId, same[0]!.id);
	console.info(`[avisos] Temporizador: «${name}»`, { familyId: k.familyId, place });
	changed(k.familyId);
	return name;
}

/** That one by its name, or all of them with null: counting or ringing. How many. */
export async function cancelTimers(k: Kitchen, personId: string, label: string | null) {
	const rows = (await timersOf(k, personId)).filter(
		(r) => !r.doneAt && (label === null || sameLabel(r.label, label))
	);
	if (!rows.length) return 0;
	await k.run((tx) =>
		tx
			.update(alarm)
			.set({ ringingSince: null, nextAt: null, doneAt: new Date() })
			.where(
				inArray(
					alarm.id,
					rows.map((r) => r.id)
				)
			)
	);
	for (const r of rows)
		if (r.ringingSince && r.place !== 'movil') void quietAtHouse(k.familyId, r.id);
	changed(k.familyId);
	return rows.length;
}

/** For the AI, with each order, as the house tells a phone's: «¿cuánto le queda?». */
export async function describeTimersOf(k: Kitchen, personId: string) {
	const now = Date.now();
	const rows = await timersOf(k, personId);
	const where = (r: Row) => (r.place === 'movil' ? '' : ` (suena en ${placeName(r.place, [])})`);
	return describeTimers(
		{
			done: rows
				.filter((r) => r.doneAt)
				.map((r) => ({
					label: r.label,
					// Over before its end: taken away; at it or after, it rang.
					how: r.doneAt! < new Date(`${r.startDay}T${r.time}`) ? 'quitado' : 'sonó',
					at: r.doneAt!.getTime()
				})),
			running: rows
				.filter((r) => !r.doneAt && !r.ringingSince && r.nextAt)
				.map((r) => ({ label: `${r.label}${where(r)}`, endsAt: r.nextAt!.getTime() })),
			ringing: rows.filter((r) => !r.doneAt && r.ringingSince),
			prepared: []
		},
		now
	);
}

// ——— When it is time ———

/**
 * A family's whose time has come, from the cloud's clock (scheduler.ts): ringing in the house, or
 * the house's music stopped; their next time, if they repeat. What is over, forgotten.
 */
export async function ringDue(k: Kitchen) {
	const now = new Date();
	const rows = await k.run((tx) =>
		tx
			.select()
			.from(alarm)
			.where(and(lte(alarm.nextAt, now), eq(alarm.paused, false)))
	);
	for (const row of rows) {
		const next = row.repeat ? nextRing(row, new Date(now.getTime() + 1000)) : null;
		const stops = row.action === 'parar_musica';
		// Only a «buenos días» (#705): said at its time, nothing to ring and stop.
		const speaks = row.briefing && row.action === 'sonar';
		// Claimed first: rung once, though two servers looked at the same moment.
		const claimed = await k.run((tx) =>
			tx
				.update(alarm)
				.set({
					nextAt: next,
					ringingSince: stops || speaks ? null : now,
					doneAt: (stops || speaks) && !next ? now : row.doneAt
				})
				.where(and(eq(alarm.id, row.id), eq(alarm.nextAt, row.nextAt!)))
				.returning({ id: alarm.id })
		);
		if (!claimed.length) continue;
		if (speaks) {
			briefingAfter(k, row.id, 0);
			continue;
		}
		console.info(`[avisos] ${stops ? 'Para la música' : 'Suena'}: «${row.label}»`, {
			familyId: k.familyId,
			place: row.place
		});
		// Rung again (it repeats, or was put off): played by a house or not, as it goes now.
		unplayed.delete(row.id);
		byMusicHouse.delete(row.id);
		void ringAtHouse(k, row).catch((error) => console.warn('[avisos] Al avisar', error));
	}
	await musicOver(k);
	// Only a notice, no one to stop it: over when the house's would stop sounding.
	const unheard = await k.run((tx) =>
		tx
			.update(alarm)
			.set(quiet)
			.where(
				and(
					eq(alarm.place, 'movil'),
					lte(alarm.ringingSince, new Date(now.getTime() - RING_MAX_MS))
				)
			)
			.returning({ id: alarm.id })
	);
	await k.run((tx) =>
		tx.delete(alarm).where(lte(alarm.doneAt, new Date(now.getTime() - KEEP_DONE_MS)))
	);
	if (rows.length || unheard.length) changed(k.familyId);
}

/** Its music just asked for: not looked at yet. */
const MUSIC_STARTS_MS = 60_000;
/** How often the house is asked whether it goes on. */
const MUSIC_ASK_MS = 20_000;
/** Over for longer than this when it is known (the house was off): too late for «buenos días». */
const BRIEFING_LATE_MS = 15 * 60_000;
/** When each one's music was last asked for, and last known to sound. In memory. */
const musicAsked = new Map<number, number>();
const musicHeard = new Map<number, number>();

/**
 * The ones waking with music whose music is over (its last song, paused, or something else put on)
 * are over too, with their «buenos días»: no one has to come and stop them. The house that plays it
 * is asked, not waited for here; one from before this, or that does not answer, changes nothing.
 */
async function musicOver(k: Kitchen) {
	const now = Date.now();
	const rows = await k.run((tx) =>
		tx
			.select()
			.from(alarm)
			.where(
				and(eq(alarm.action, 'musica'), lte(alarm.ringingSince, new Date(now - MUSIC_STARTS_MS)))
			)
	);
	for (const row of rows) {
		if (unplayed.has(row.id) || now - (musicAsked.get(row.id) ?? 0) < MUSIC_ASK_MS) continue;
		musicAsked.set(row.id, now);
		void askIfOver(k, row).catch((error) => {
			if (!houseAsleep(error))
				console.warn('[avisos] No se sabe si sigue la música', {
					id: row.id,
					error: String(error)
				});
		});
	}
}

async function askIfOver(k: Kitchen, row: Row) {
	const music = await musicOf(k, row);
	if (!music) return;
	const path = `/avisos/${row.id}`;
	const { sounds } = music.satelliteId
		? await (
				await musicHouse()
			).tellMusicHouse<{ sounds: boolean }>(k.familyId, path, {
				method: 'GET',
				satelliteId: music.satelliteId
			})
		: await tellHouse<{ sounds: boolean }>(k.familyId, path);
	if (sounds) {
		musicHeard.set(row.id, Date.now());
		return;
	}
	// Known from this ring, or since it began: not from another day's.
	const since = row.ringingSince!.getTime();
	const heard = Math.max(since, musicHeard.get(row.id) ?? 0);
	musicAsked.delete(row.id);
	musicHeard.delete(row.id);
	// Stopped, or rung again, while the house answered: not this one.
	if ((await rowOf(k, row.id))?.ringingSince?.getTime() !== since) return;
	// After a restart, not known here: its speakers go back to what they had there.
	if (music.satelliteId) byMusicHouse.set(row.id, music.satelliteId);
	console.info(`[avisos] Se acabó su música: «${row.label}»`, { id: row.id });
	await stopAlarm(k, row.id, { briefing: Date.now() - heard < BRIEFING_LATE_MS });
}

/**
 * The house rings it (or stops its music), and says where; and the phones of whom it is for, or of
 * everyone if it is the house's, are told, with the app closed (Web Push). With the app open, the
 * banner says it. Its music through the music house (#762) when it plays in that satellite's room.
 * Not played by any house: its satellites say it themselves (`unplayed`).
 */
async function ringAtHouse(k: Kitchen, row: Row) {
	const own = await familySatellites(k.familyId);
	let where = placeName(row.place, own);
	// One of Seilide's satellites hears it itself (`ringingFor`); «casa» without a house, too.
	// Its music (#703): the house plays it, also where one of Seilide's satellites is (its speaker);
	// or the music house (#762), if it is the one that plays there.
	const music = await musicOf(k, row);
	const atHouse =
		!music?.satelliteId &&
		row.place !== 'movil' &&
		(music !== null || !own.some((s) => `satelite:${s.id}` === row.place)) &&
		(row.place !== 'casa' || (await familyHasHouse(k.familyId)));
	const ring = {
		id: row.id,
		label: row.label,
		place: row.place,
		action: music ? 'musica' : row.action,
		...(music ? { trackIds: music.trackIds, speakerId: music.speakerId } : {})
	};
	// What the house answers: where; and, since #762, whether its music is on (none: it is).
	type Rung = { where: string; music?: boolean };
	const missed = () => {
		if (row.action === 'parar_musica') return;
		unplayed.add(row.id);
		changed(k.familyId);
	};
	if (music?.satelliteId)
		try {
			const { tellMusicHouse } = await musicHouse();
			const rung = await tellMusicHouse<Rung>(k.familyId, '/avisos', {
				body: ring,
				satelliteId: music.satelliteId
			});
			byMusicHouse.set(row.id, music.satelliteId);
			// Its songs not there, or no Snapcast: it rings as one with no music, where it is.
			if (rung.music === false) missed();
		} catch (error) {
			if (!houseAsleep(error))
				console.warn('[avisos] La casa de música no contesta', {
					id: row.id,
					error: String(error)
				});
			missed();
		}
	else if (atHouse)
		try {
			const rung = await tellHouse<Rung>(k.familyId, '/avisos', ring);
			where = rung.where;
			if (music && rung.music === false) missed();
		} catch (error) {
			if (!houseAsleep(error))
				console.warn('[avisos] La casa no contesta', { id: row.id, error: String(error) });
			where = own.length ? 'los satélites, que la casa no contesta' : 'la casa, que no contesta';
			missed();
		}
	if (row.action === 'parar_musica') return;
	const people = await k.run(async (tx) => (await peopleOf(tx, [row.id]))(row.id));
	await tell(k.familyId, await toldOf(k, people), {
		kind: 'alarma',
		title: `${row.kind === 'temporizador' ? '⏲️' : '⏰'} ${row.label}`,
		body: `Sonando en ${where}`,
		tag: `alarma-${row.id}`,
		url: '/agenda/alarmas',
		// Later, it has stopped sounding: no use.
		ttl: RING_MAX_MS / 1000
	});
}

/**
 * What plays for one that wakes with music (#703): its songs, and the one speaker if it is a
 * satellite's with Snapcast; null if it has none, or it cannot be heard there (no house, a
 * satellite without Snapcast): then it rings as any other. Its songs from the music house (#762,
 * `music.house`) only where that house plays, a satellite of its snapserver (`satelliteId`, the one
 * that calls it).
 */
async function musicOf(k: Kitchen, row: Pick<Row, 'action' | 'music' | 'place'>) {
	if (row.action !== 'musica' || !row.music) return null;
	const satellite = row.place.startsWith('satelite:') ? row.place.slice('satelite:'.length) : null;
	if (row.music.house === 'musica') {
		if (!satellite || !(await musicHouseRoom(k, satellite))) return null;
		return {
			trackIds: row.music.trackIds,
			speakerId: snapclientIdOf(satellite),
			satelliteId: satellite
		};
	}
	if (!(await familyHasHouse(k.familyId))) return null;
	if (row.place === 'casa') return { trackIds: row.music.trackIds, speakerId: null };
	if (!satellite || !(await snapserverOf(k, satellite))) return null;
	return { trackIds: row.music.trackIds, speakerId: snapclientIdOf(satellite) };
}

// ——— The satellites Seilide serves (#296) ———

/** The house's timers of a place (a satellite): for no one, counting, ringing, or over a while ago. */
async function timersAt(k: Kitchen, place: AlarmPlace) {
	return k.run(async (tx) => {
		const rows = await tx
			.select()
			.from(alarm)
			.where(and(eq(alarm.kind, 'temporizador'), eq(alarm.place, place)));
		const of = await peopleOf(
			tx,
			rows.map((r) => r.id)
		);
		return rows.filter((r) => !of(r.id).length);
	});
}

/**
 * «Pon un temporizador de media hora», said to one of Seilide's satellites: rings there once at
 * its end, for anyone in the room. One with the same name starts over. Its name.
 */
export async function startTimerAt(
	k: Kitchen,
	place: AlarmPlace,
	{ label, seconds }: { label: string; seconds: number }
) {
	const rows = await timersAt(k, place);
	const name = nameFor(rows, label, seconds);
	const same = rows.filter((r) => !r.doneAt && sameLabel(r.label, name));
	const end = new Date(Date.now() + seconds * 1000);
	await k.run(async (tx) => {
		if (same.length)
			await tx.delete(alarm).where(
				inArray(
					alarm.id,
					same.map((r) => r.id)
				)
			);
		await tx.insert(alarm).values({
			familyId: k.familyId,
			kind: 'temporizador',
			label: name,
			place,
			userId: k.userId,
			time: `${localTime(end)}:${String(end.getSeconds()).padStart(2, '0')}`,
			startDay: localDay(end),
			nextAt: end
		});
	});
	console.info(`[avisos] Temporizador: «${name}»`, { familyId: k.familyId, place });
	changed(k.familyId);
	return name;
}

/** That one there by its name, or all of them with null: counting or ringing. How many. */
export async function cancelTimersAt(k: Kitchen, place: AlarmPlace, label: string | null) {
	const rows = (await timersAt(k, place)).filter(
		(r) => !r.doneAt && (label === null || sameLabel(r.label, label))
	);
	if (!rows.length) return 0;
	await k.run((tx) =>
		tx
			.update(alarm)
			.set({ ringingSince: null, nextAt: null, doneAt: new Date() })
			.where(
				inArray(
					alarm.id,
					rows.map((r) => r.id)
				)
			)
	);
	changed(k.familyId);
	return rows.length;
}

/** For the AI, with each order said there: «¿cuánto le queda?». */
export async function describeTimersAt(k: Kitchen, place: AlarmPlace) {
	const rows = await timersAt(k, place);
	return describeTimers(
		{
			done: rows
				.filter((r) => r.doneAt)
				.map((r) => ({
					label: r.label,
					how: r.doneAt! < new Date(`${r.startDay}T${r.time}`) ? 'quitado' : 'sonó',
					at: r.doneAt!.getTime()
				})),
			running: rows
				.filter((r) => !r.doneAt && !r.ringingSince && r.nextAt)
				.map((r) => ({ label: r.label, endsAt: r.nextAt!.getTime() })),
			ringing: rows.filter((r) => !r.doneAt && r.ringingSince),
			prepared: []
		},
		Date.now()
	);
}

/**
 * The whole house's timers (a rule's, «sacar las bebidas del congelador»; one said «en casa»), for
 * the AI wherever it is spoken to (#557): they ring on every satellite, so any of them, the Vista or
 * a phone may be asked about them, or to stop them (`cancel_timer` with `house_timer`).
 */
export async function describeHouseTimers(k: Kitchen) {
	return (await describeTimersAt(k, 'casa')).map((line) => `${line} (de toda la casa)`);
}

/**
 * The whole house's timers counting or ringing (#557), for the Vista: what, when they end (null,
 * ringing), and whether it rings.
 */
export async function houseTimers(k: Kitchen) {
	return (await timersAt(k, 'casa'))
		.filter((r) => !r.doneAt && (r.ringingSince || r.nextAt))
		.map((r) => ({
			id: r.id,
			label: r.label,
			endsAt: r.ringingSince ? null : r.nextAt!.getTime(),
			ringing: Boolean(r.ringingSince)
		}))
		.sort((a, b) => (a.endsAt ?? 0) - (b.endsAt ?? 0));
}

/** One of the whole house's timers taken away (or stopped) by its id, from the Vista. Whether it was. */
export async function cancelHouseTimer(k: Kitchen, id: number) {
	if (!(await timersAt(k, 'casa')).some((r) => r.id === id && !r.doneAt)) return false;
	await k.run((tx) =>
		tx
			.update(alarm)
			.set({ ringingSince: null, nextAt: null, doneAt: new Date() })
			.where(eq(alarm.id, id))
	);
	changed(k.familyId);
	return true;
}

/** Ringing there: its own and the whole house's. */
async function ringingAt(k: Kitchen, place: AlarmPlace) {
	return k.run((tx) =>
		tx
			.select({
				id: alarm.id,
				label: alarm.label,
				place: alarm.place,
				action: alarm.action,
				music: alarm.music,
				briefing: alarm.briefing
			})
			.from(alarm)
			.where(and(isNotNull(alarm.ringingSince), inArray(alarm.place, [place, 'casa'])))
	);
}

/**
 * What rings where one of Seilide's satellites is, as the house tells its own (/api/satelite/avisos):
 * all of it, which its wake word stops; and what it says itself: its own, and the whole house's
 * only when no Snapcast brings it there. With a house and a snapserver in Ajustes, the house says
 * those through Snapcast (its alarms.ts), heard there too: one voice, at once in every room, not
 * the satellite's own a few seconds before the house's (2026-11-13).
 */
export async function ringingFor(k: Kitchen, satelliteId: string) {
	const rows = await ringingAt(k, `satelite:${satelliteId}`);
	const wholeHouse = rows.some((r) => r.place === 'casa');
	const snapserver = wholeHouse ? await snapserverOf(k, satelliteId) : null;
	// Its snapserver the music house's (#762): the house's Snapcast does not reach its room, so the
	// whole house's (its music too) it says itself.
	const apart = snapserver !== null && (await musicHouseRoom(k, satelliteId));
	const bySnapcast =
		wholeHouse && snapserver !== null && !apart && (await familyHasHouse(k.familyId));
	// Waking with music (#703): the house plays it there; the satellite only stops it.
	// Played by no house (#762): said here, as one with no music.
	const withMusic = new Set<number>();
	for (const r of rows)
		if (!unplayed.has(r.id) && !(apart && r.place === 'casa') && (await musicOf(k, r)))
			withMusic.add(r.id);
	return {
		ringing: rows.map((r) => r.label),
		play: rows
			.filter(
				(r) => (!bySnapcast || r.place !== 'casa' || unplayed.has(r.id)) && !withMusic.has(r.id)
			)
			.map((r) => r.label)
	};
}

/**
 * Its wake word while something rings there: quiet, as a touch would; the whole house's too, and
 * the house told. How many.
 */
export async function stopRingingAt(k: Kitchen, place: AlarmPlace) {
	const rows = await ringingAt(k, place);
	if (!rows.length) return 0;
	await k.run((tx) =>
		tx
			.update(alarm)
			.set(quiet)
			.where(
				inArray(
					alarm.id,
					rows.map((r) => r.id)
				)
			)
	);
	for (const r of rows) {
		stoppedAt.set(r.id, Date.now());
		if (
			byMusicHouse.has(r.id) ||
			((r.place === 'casa' || r.action === 'musica') && (await familyHasHouse(k.familyId)))
		)
			void quietAtHouse(k.familyId, r.id);
		unplayed.delete(r.id);
		if (r.briefing) briefingAfter(k, r.id, BRIEFING_WAIT_MS);
	}
	changed(k.familyId);
	return rows.length;
}
