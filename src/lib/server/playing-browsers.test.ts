import { describe, expect, test } from 'bun:test';
import { browsersPlaying, notePlaying } from './playing-browsers.ts';

/** The house's browsers playing (#708), for a rule's «salvo que haya algo sonando». */
describe('browsers playing', () => {
	const t0 = Date.now();

	test('moving is playing; still for 20 s, paused; silent for a minute, gone', () => {
		notePlaying('tv', { episodeId: 1 }, 10, 'la TV');
		expect(browsersPlaying(t0)).toHaveLength(1);
		// Paused: the same position sent again does not move it.
		notePlaying('tv', { episodeId: 1 }, 10, 'la TV');
		expect(browsersPlaying(t0 + 25_000)).toHaveLength(0);
		expect(browsersPlaying(t0 + 61_000)).toHaveLength(0);
		notePlaying('tv', { episodeId: 1 }, 15, 'la TV');
		expect(browsersPlaying()).toMatchObject([{ device: 'la TV', target: { episodeId: 1 } }]);
	});

	test('a phone may be out of the house: left out', () => {
		notePlaying('tv', { episodeId: 1 }, 20, 'el móvil');
		notePlaying('movil', { movieId: 2 }, 5, 'el móvil');
		expect(browsersPlaying()).toHaveLength(0);
	});
});
