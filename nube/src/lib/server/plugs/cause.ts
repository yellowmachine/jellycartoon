import { eq } from 'drizzle-orm';
import { localDay, localTime } from 'comun/agenda.ts';
import {
	causeOf,
	guessCause,
	scheduledNear,
	type CauseInput,
	type SwitchCause
} from '#lib/plug-cause.ts';
import { plug, plugSchedule } from '../db/schema.ts';
import { asFamily } from '../family.ts';

/** A while on in place of its schedules still counts as one just after it ends (its «off»). */
const HOUR_MS = 3_600_000;

/**
 * What last switched each plug (plug-cause.ts), kept on it. Seilide says what it is about to do
 * before it does it (`expect`): the plug tells the change on its connection, sometimes before it
 * answers, and that change is then known. A change no one here expected is guessed by its moment.
 * Only real changes are kept: on already, a rule that says «on» leaves what had switched it on.
 */

const TIME_ZONE = process.env.TZ || 'Europe/Madrid';
/** An expected change heard within this long is the expected one. */
export const EXPECT_MS = 30_000;

interface Expected {
	cause: CauseInput;
	/** Which way; null, either (a pause, a rule asked of the satellite). */
	on: boolean | null;
	/** Back the other way after these seconds. */
	backAfterS?: number;
	until: number;
	/** Seilide's own doing (the pause, the long heat): it does not replace one said before it. */
	weak: boolean;
}

const EXPECTED = Symbol.for('seilide.enchufes.causas');
const globals = globalThis as unknown as Record<symbol, Map<string, Expected> | undefined>;
const expected = (globals[EXPECTED] ??= new Map());

/** About to switch it, for this: what it says when the change comes. */
export function expect(
	plugId: string,
	cause: CauseInput,
	on: boolean | null,
	opts: { backAfterS?: number; weak?: boolean } = {}
) {
	const now = Date.now();
	const before = expected.get(plugId);
	if (opts.weak && before && !before.weak && before.until > now) return;
	expected.set(plugId, {
		cause,
		on,
		backAfterS: opts.backAfterS,
		until: now + EXPECT_MS,
		weak: opts.weak ?? false
	});
}

/** It did not go: nothing to expect. */
export function unexpect(plugId: string, cause: CauseInput) {
	if (expected.get(plugId)?.cause === cause) expected.delete(plugId);
}

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: TIME_ZONE });
const clock = new Intl.DateTimeFormat('en-GB', {
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23',
	timeZone: TIME_ZONE
});
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekMoment = (at: Date) => ({
	weekday: DAYS.indexOf(weekday.format(at)),
	time: clock.format(at)
});

/**
 * It went on or off (a change on its connection, not its whole state on connecting): what did it,
 * kept. `timerUntil`, when its own timer was to switch it back.
 */
export async function switched(
	familyId: string,
	plugId: string,
	on: boolean,
	timerUntil: number | null,
	now = new Date()
) {
	const wait = expected.get(plugId);
	if (wait && wait.until >= now.getTime() && (wait.on === null || wait.on === on)) {
		expected.delete(plugId);
		const until = wait.backAfterS ? new Date(now.getTime() + wait.backAfterS * 1000) : null;
		return keep(familyId, plugId, {
			...wait.cause,
			on,
			at: now.toISOString(),
			...(until ? { until: until.toISOString() } : {})
		});
	}
	const { previous, schedules, window } = await asFamily(familyId, async (tx) => ({
		previous: causeOf(
			(await tx.select({ c: plug.lastSwitch }).from(plug).where(eq(plug.id, plugId)))[0]?.c
		),
		schedules: await tx
			.select({ days: plugSchedule.days, start: plugSchedule.start, end: plugSchedule.end })
			.from(plugSchedule)
			.where(eq(plugSchedule.plugId, plugId)),
		window: (
			await tx
				.select({
					from: plug.skipFrom,
					until: plug.skipUntil,
					on: plug.skipOn,
					windowFrom: plug.windowFrom
				})
				.from(plug)
				.where(eq(plug.id, plugId))
		)[0]
	}));
	// On through its skip (#741): its two jobs of that day are its schedule then.
	if (window?.on && window.from && window.until && window.until.getTime() > now.getTime() - HOUR_MS)
		schedules.push({
			days: [new Date(`${localDay(window.windowFrom ?? window.from)}T12:00:00Z`).getUTCDay()],
			start: localTime(window.windowFrom ?? window.from),
			end: localTime(window.until)
		});
	// Told just before it was heard (a satellite's rule, told at once): that says it.
	if (
		previous &&
		previous.on === on &&
		Math.abs(new Date(previous.at).getTime() - now.getTime()) <= 2 * 60_000
	)
		return;
	await keep(
		familyId,
		plugId,
		guessCause({
			on,
			at: now,
			timerUntil,
			previous,
			scheduled: scheduledNear(schedules, on, weekMoment(now))
		})
	);
}

/**
 * What its satellite did alone with one of its rules (#651), told now or later: kept if nothing
 * else switched it after, as the change it heard was guessed («a mano») until then.
 */
export async function satelliteSwitched(familyId: string, plugId: string, cause: SwitchCause) {
	await asFamily(familyId, async (tx) => {
		const [row] = await tx
			.select({ c: plug.lastSwitch, output: plug.output })
			.from(plug)
			.where(eq(plug.id, plugId));
		if (!row) return;
		const before = causeOf(row.c);
		const at = new Date(cause.at).getTime();
		// Guessed for the change it did; or older than it: this says it better.
		const near = before && Math.abs(new Date(before.at).getTime() - at) <= 2 * 60_000;
		const replaces =
			!before ||
			new Date(before.at).getTime() < at ||
			(near && (before.by === 'mano' || before.by === 'horario'));
		if (!replaces || (row.output !== null && row.output !== cause.on)) return;
		await tx.update(plug).set({ lastSwitch: cause }).where(eq(plug.id, plugId));
	});
}

async function keep(familyId: string, plugId: string, cause: SwitchCause) {
	await asFamily(familyId, (tx) =>
		tx.update(plug).set({ lastSwitch: cause }).where(eq(plug.id, plugId))
	);
}
