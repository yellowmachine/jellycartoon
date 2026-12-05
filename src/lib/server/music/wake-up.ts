import type { MusicTrack, SnapcastWhere } from 'comun/music.ts';
import { log } from '#lib/server/log.ts';
import { stopDjOnSnapcast } from './dj.ts';
import { controlSnapcast, queueOnSnapcast, snapcastNow, soundOn } from './snapcast.ts';

/**
 * An alarm's music (#703): where it rings (one speaker or the whole house), from low, rising to
 * the volume each speaker had in a minute; stopped by the alarm, each one back to it. A speaker
 * someone moves meanwhile is left as they put it.
 */

/** Where it starts: this part of each one's volume, never under `LOWEST`. */
const START = 0.15;
const LOWEST = 5;
const RAMP_MS = 60_000;
const STEP_MS = 3_000;

let waking: {
	alarmId: number;
	speakers: { id: string; to: number; now: number }[];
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
	const speakers = on.map((s) => ({
		id: s.id,
		to: s.volume,
		now: Math.max(LOWEST, Math.round(s.volume * START))
	}));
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
		if (done === 1 && waking?.timer === timer) {
			clearInterval(timer);
			waking = { ...waking, speakers: [] };
		}
	}, STEP_MS);
	waking = { alarmId, speakers, timer };
	log.info('avisos', 'Despierta con música', { alarmId, tracks: tracks.length, where });
}

/** Whether this alarm is the one waking with music. */
export const wakingWith = (alarmId: number) => waking?.alarmId === alarmId;

/** Stopped: the music stops and each speaker goes back to what it had, if not moved meanwhile. */
export async function endWakeUp() {
	const was = waking;
	if (!was) return;
	waking = null;
	clearInterval(was.timer);
	await controlSnapcast({ action: 'stop' }).catch(() => {});
	const known = snapcastNow().speakers ?? [];
	await Promise.all(
		was.speakers
			.filter((s) => known.find((k) => k.id === s.id)?.volume === s.now)
			.map((s) => setVolume(s.id, s.to))
	);
}
