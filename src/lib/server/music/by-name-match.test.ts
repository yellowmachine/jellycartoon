import { describe, expect, test } from 'bun:test';
import { findByName, nameIndex, placeSongs } from './by-name-match.ts';

const folder = nameIndex([
	{ id: 1, title: 'Héroe de leyenda', artist: 'Héroes del Silencio', durationSec: 250 },
	{ id: 2, title: 'Yesterday', artist: 'The Beatles', durationSec: 125 },
	{ id: 3, title: 'Yesterday', artist: 'The Beatles', durationSec: 160 },
	{ id: 4, title: 'Yesterday', artist: 'Otro', durationSec: 125 },
	{
		id: 5,
		title: 'Pista 1',
		customTitle: 'Entre dos tierras',
		artist: null,
		albumArtist: 'Héroes del Silencio',
		durationSec: 370
	}
]);

describe('the house’s songs by name (#700)', () => {
	test('the same title and artist, accents and case aside; the album’s artist too', () => {
		const song = (title: string, artist: string, durationSec: number | null = null) =>
			findByName(folder, { title, artist, durationSec });
		expect(song('heroe de leyenda', 'HEROES DEL SILENCIO')).toBe(1);
		expect(song('Entre dos tierras', 'Héroes del Silencio')).toBe(5);
		expect(song('Héroe de leyenda', 'Otro')).toBeNull();
		expect(song('Héroe', 'Héroes del Silencio')).toBeNull();
	});

	test('among several of the same artist, the closest in length', () => {
		expect(
			findByName(folder, { title: 'Yesterday', artist: 'The Beatles', durationSec: 158 })
		).toBe(3);
		expect(findByName(folder, { title: 'Yesterday', artist: 'Otro', durationSec: 160 })).toBe(4);
	});

	test('in order, where the one on lands, and how many are not there', () => {
		const missingOne = { title: 'No está', artist: 'Nadie', durationSec: 100 };
		const beatles = { title: 'Yesterday', artist: 'The Beatles', durationSec: 125 };
		expect(placeSongs([7, beatles, 8], 1, folder)).toEqual({
			ids: [7, 2, 8],
			start: 1,
			fromStart: false,
			missing: 0
		});
		// The one on is not in the house: the next one, from its beginning.
		expect(placeSongs([7, missingOne, 8], 1, folder)).toEqual({
			ids: [7, 8],
			start: 1,
			fromStart: true,
			missing: 1
		});
		// Nothing found from it on: from the first.
		expect(placeSongs([7, missingOne], 1, folder)).toMatchObject({ start: 0, fromStart: true });
	});
});
