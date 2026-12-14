import { expect, mock, test } from 'bun:test';

/** An alarm's music (#703): its speakers on a fake Snapcast, their volume as it is set. */
const volumes = new Map<string, number>();
const speakers = [
	{ id: 'dormitorio', connected: true, muted: false },
	{ id: 'salon', connected: true, muted: false }
];
mock.module('./snapcast.ts', () => ({
	snapcastNow: () => ({ speakers: speakers.map((s) => ({ ...s, volume: volumes.get(s.id)! })) }),
	controlSnapcast: async (o: { action: string; speakerId?: string; value?: number }) => {
		if (o.action === 'volume') volumes.set(o.speakerId!, o.value!);
	},
	soundOn: async () => {},
	queueOnSnapcast: async () => {}
}));
mock.module('./dj.ts', () => ({ stopDjOnSnapcast: () => {} }));
mock.module('#lib/server/log.ts', () => ({ log: { info: () => {}, warn: () => {} } }));

const { endWakeUp, wakeUpWith } = await import('./wake-up.ts');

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
