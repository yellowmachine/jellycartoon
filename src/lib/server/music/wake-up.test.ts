import { expect, mock, test } from 'bun:test';
import type { MusicTrack } from 'comun/music.ts';

/** An alarm's music (#703): its speakers on a fake Snapcast, their volume as it is set. */
const volumes = new Map<string, number>();
const speakers = [
	{ id: 'dormitorio', connected: true, muted: false },
	{ id: 'salon', connected: true, muted: false }
];
/** What its mpv plays, and whether it was told to stop. */
const playing = { active: false, paused: false, track: null as { id: number } | null };
let stops = 0;
mock.module('./snapcast.ts', () => ({
	snapcastNowLive: async () => ({ ...playing }),
	snapcastNow: () => ({ speakers: speakers.map((s) => ({ ...s, volume: volumes.get(s.id)! })) }),
	controlSnapcast: async (o: { action: string; speakerId?: string; value?: number }) => {
		if (o.action === 'volume') volumes.set(o.speakerId!, o.value!);
		if (o.action === 'stop') stops++;
	},
	soundOn: async () => {},
	queueOnSnapcast: async () => {}
}));
mock.module('./dj.ts', () => ({ stopDjOnSnapcast: () => {} }));
mock.module('#lib/server/log.ts', () => ({ log: { info: () => {}, warn: () => {} } }));

const { endWakeUp, wakeUpSounds, wakeUpWith } = await import('./wake-up.ts');

test('a speaker left low: rises to the least, and goes back to what it had', async () => {
	volumes.set('dormitorio', 25).set('salon', 30);
	await wakeUpWith(1, [], { speakerId: 'dormitorio' });
	// From 15 % of where it ends, 60 %: never as low as it was left.
	expect(volumes.get('dormitorio')).toBe(9);
	// Only its speaker.
	expect(volumes.get('salon')).toBe(30);
	await endWakeUp();
	expect(volumes.get('dormitorio')).toBe(25);
});

test('a speaker loud enough: rises to its own', async () => {
	volumes.set('dormitorio', 80);
	await wakeUpWith(2, [], { speakerId: 'dormitorio' });
	expect(volumes.get('dormitorio')).toBe(12);
	await endWakeUp();
	expect(volumes.get('dormitorio')).toBe(80);
});

test('moved by someone meanwhile: left as they put it', async () => {
	volumes.set('dormitorio', 25);
	await wakeUpWith(3, [], { speakerId: 'dormitorio' });
	volumes.set('dormitorio', 40);
	await endWakeUp();
	expect(volumes.get('dormitorio')).toBe(40);
});

const songs = [11, 12].map((id) => ({ track: { id } as MusicTrack, path: `/${id}.opus` }));

test('its music sounds until its last song, a pause, or something else put on', async () => {
	await wakeUpWith(4, songs, { speakerId: 'dormitorio' });
	Object.assign(playing, { active: true, paused: false, track: { id: 12 } });
	expect(await wakeUpSounds(4)).toBe(true);
	// Another alarm's is not it.
	expect(await wakeUpSounds(5)).toBe(false);
	playing.paused = true;
	expect(await wakeUpSounds(4)).toBe(false);
	Object.assign(playing, { paused: false, track: { id: 99 } });
	expect(await wakeUpSounds(4)).toBe(false);
	Object.assign(playing, { active: false, track: null });
	expect(await wakeUpSounds(4)).toBe(false);
	await endWakeUp();
});

test('stopped: its music stops, but not what was put on after it', async () => {
	stops = 0;
	Object.assign(playing, { active: true, paused: false, track: { id: 11 } });
	await wakeUpWith(6, songs, { speakerId: 'dormitorio' });
	await endWakeUp();
	expect(stops).toBe(1);
	await wakeUpWith(7, songs, { speakerId: 'dormitorio' });
	playing.track = { id: 99 };
	await endWakeUp();
	expect(stops).toBe(1);
});
