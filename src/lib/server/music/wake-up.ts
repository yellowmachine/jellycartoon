import type { MusicTrack, SnapcastWhere } from 'comun/music.ts';
import { log } from '#lib/server/log.ts';
import { stopDjOnSnapcast } from './dj.ts';
import {
	controlSnapcast,
	queueOnSnapcast,
	snapcastNow,
	snapcastNowLive,
	soundOn
} from './snapcast.ts';

/**
 * An alarm's music (#703): where it rings (one speaker or the whole house), from low, rising in a
 * minute to the volume each speaker had, or to `LEAST_END` if it had less (a speaker left at 25 %
 * woke no one, 2026-12-14); stopped by the alarm, each one back to what it had. A speaker someone
 * moves meanwhile is left as they put it.
 */

/** Where it starts: this part of each one's volume, never under `LOWEST`. */
const START = 0.15;
const LOWEST = 5;
/** Where it ends at least, whatever the speaker had. */
const LEAST_END = 60;
const RAMP_MS = 60_000;
const STEP_MS = 3_000;

let waking: {
	alarmId: number;
	/** Its songs, to tell them from what someone puts on after. */
	trackIds: Set<number>;
	/** `back`: what it had, for when it stops; `to`: where it rises. */
	speakers: { id: string; back: number; to: number; now: number }[];
	timer: ReturnType<typeof setInterval>;
} | null = null;

const setVolume = (speakerId: string, value: number) =>
	controlSnapcast({ action: 'volume', speakerId, value }).catch(() => {});

export async function wakeUpWith(
	alarmId: number,
	tracks: { track: MusicTrack; path: string }[],
	where: SnapcastWhere
) {
	await endWakeUp();
	stopDjOnSnapcast();
	await soundOn(where);
	const on = (snapcastNow().speakers ?? []).filter(
		(s) => s.connected && !s.muted && (where === 'house' || s.id === where.speakerId)
	);
	const speakers = on.map((s) => {
		const to = Math.max(s.volume, LEAST_END);
		return { id: s.id, back: s.volume, to, now: Math.max(LOWEST, Math.round(to * START)) };
	});
	await Promise.all(speakers.map((s) => setVolume(s.id, s.now)));
	await queueOnSnapcast(tracks, { replace: true });
	const started = Date.now();
	const timer = setInterval(() => {
		const done = Math.min(1, (Date.now() - started) / RAMP_MS);
		const known = snapcastNow().speakers ?? [];
		for (const s of speakers) {
			// Moved by someone: theirs from now on.
			if (known.find((k) => k.id === s.id)?.volume !== s.now) continue;
			const next = Math.round(s.now + (s.to - s.now) * done);
			if (next !== s.now) {
				s.now = next;
				void setVolume(s.id, next);
			}
		}
		// Up: kept, to go back to what each had when it stops.
		if (done === 1) clearInterval(timer);
	}, STEP_MS);
	waking = { alarmId, trackIds: new Set(tracks.map((t) => t.track.id)), speakers, timer };
	log.info('avisos', 'Despierta con música', { alarmId, tracks: tracks.length, where });
}

/** Whether this alarm is the one waking with music. */
export const wakingWith = (alarmId: number) => waking?.alarmId === alarmId;

/** Its songs are what sounds now: not over, nor paused, nor something else put on. */
async function itsMusicOn(trackIds: Set<number>) {
	const now = await snapcastNowLive();
	return Boolean(now?.active && !now.paused && now.track && trackIds.has(now.track.id));
}

/** Whether this alarm's music still sounds: Seilide asks, to say its «buenos días» when it ends. */
export const wakeUpSounds = async (alarmId: number) =>
	waking?.alarmId === alarmId && (await itsMusicOn(waking.trackIds));

/**
 * Stopped: its music stops, but not what someone put on after it, and each speaker goes back to
 * what it had, if not moved meanwhile.
 */
export async function endWakeUp() {
	const was = waking;
	if (!was) return;
	waking = null;
	clearInterval(was.timer);
	if (await itsMusicOn(was.trackIds)) await controlSnapcast({ action: 'stop' }).catch(() => {});
	const known = snapcastNow().speakers ?? [];
	await Promise.all(
		was.speakers
			.filter((s) => known.find((k) => k.id === s.id)?.volume === s.now)
			.map((s) => setVolume(s.id, s.back))
	);
}
