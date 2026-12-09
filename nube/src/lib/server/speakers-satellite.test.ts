import { expect, mock, test } from 'bun:test';

/** Altavoces through the satellites (#751): the last word of a connected one, and its orders. */
const nudged: string[] = [];
let here: string[] = [];
mock.module('#lib/server/satellite-live.ts', () => ({
	nudgeSatellite: (id: string) => void nudged.push(id),
	presenceOf: (ids: string[]) => ({ here: ids.filter((id) => here.includes(id)), canAsk: [] })
}));
mock.module('#lib/server/satellites.ts', () => ({
	familySatellites: async (familyId: string) =>
		familyId === 'f1'
			? [
					{ id: 's1', name: 'Dormitorio' },
					{ id: 's2', name: 'Salón' }
				]
			: []
}));

const {
	FRESH_MS,
	orderSpeakers,
	satelliteSpeakers,
	speakerOrderAnswered,
	speakerOrdersFor,
	speakersSaid
} = await import('./speakers-satellite.ts');

const status = (playing: boolean) => ({
	streams: [
		{
			id: 'Casa',
			playing,
			playback: null,
			can: { play: false, pause: false, next: false, previous: false, stop: false },
			meta: null
		}
	],
	groups: []
});

test('lo dice el satélite conectado que habló el último, y no hace mucho', async () => {
	const now = Date.now();
	speakersSaid('f1', 's1', 'salon.local', status(false), now - 20_000);
	speakersSaid('f1', 's2', 'salon.local', status(true), now - 5_000);
	// Another family's word never counts.
	speakersSaid('f2', 's3', 'otra.local', status(true), now);
	here = ['s1', 's2'];
	expect((await satelliteSpeakers('f1', now))!.satelliteId).toBe('s2');
	here = ['s1'];
	expect((await satelliteSpeakers('f1', now))!.status.streams[0]!.playing).toBe(false);
	expect(await satelliteSpeakers('f1', now + FRESH_MS)).toBeNull();
	here = [];
	expect(await satelliteSpeakers('f1', now)).toBeNull();
	expect(await satelliteSpeakers('f2', now)).toBeNull();
});

test('una orden va al satélite en sus avisos y vuelve con lo que dijo', async () => {
	here = ['s2'];
	speakersSaid('f1', 's2', 'salon.local', status(true));
	const said = orderSpeakers('f1', { kind: 'silencio', groupId: 'g1', muted: true });
	await new Promise((r) => setTimeout(r, 10));
	expect(nudged).toContain('s2');
	const [order] = speakerOrdersFor('s2');
	expect(order).toMatchObject({ kind: 'silencio', groupId: 'g1', muted: true });
	// Only its own satellite answers it.
	expect(speakerOrderAnswered('s1', { id: order!.id })).toBe(false);
	expect(speakerOrderAnswered('s2', { id: order!.id, problem: 'El snapserver dice: no' })).toBe(
		true
	);
	expect(await said).toBe('El snapserver dice: no');
	here = [];
	expect(await orderSpeakers('f1', { kind: 'silencio', groupId: 'g1', muted: false })).toBe(
		'Ningún satélite está mirando los altavoces'
	);
});
