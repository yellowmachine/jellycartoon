import { describe, expect, test } from 'bun:test';
import { findByName, nameIndex } from 'comun/by-name.ts';
import { placeSongs } from './by-name-match.ts';

const song = (id: number, title: string, artist: string, durationSec: number) => ({
	id,
	titles: [title],
	artists: [artist],
	durationSec
});

const folder = nameIndex([
	song(1, 'Héroe de leyenda', 'Héroes del Silencio', 250),
	song(2, 'Yesterday', 'The Beatles', 125),
	song(3, 'Yesterday', 'The Beatles', 160),
	song(4, 'Yesterday', 'Otro', 125),
	{
		id: 5,
		titles: ['Entre dos tierras', 'Pista 1'],
		artists: [null, 'Héroes del Silencio'],
		durationSec: 370
	}
]);

describe('the house’s songs by name (#700)', () => {
	test('the same title and artist, accents and case aside; the album’s artist too', () => {
		const song = (title: string, artist: string, durationSec: number | null = null) =>
			findByName(folder, { titles: [title], artists: [artist], durationSec });
		expect(song('heroe de leyenda', 'HEROES DEL SILENCIO')).toBe(1);
		expect(song('Entre dos tierras', 'Héroes del Silencio')).toBe(5);
		expect(song('Héroe de leyenda', 'Otro')).toBeNull();
		expect(song('Héroe', 'Héroes del Silencio')).toBeNull();
	});

	test('by any of its names (#801): the title shown or the one tagged, its artist or its album’s', () => {
		expect(
			findByName(folder, {
				titles: ['Otro nombre', 'Yesterday'],
				artists: ['Varios', 'the beatles'],
				durationSec: 125
			})
		).toBe(2);
		// Nothing known of it: none.
		expect(findByName(folder, { titles: [], artists: [], durationSec: null })).toBeNull();
	});

	test('among several of the same artist, the closest in length', () => {
		expect(
			findByName(folder, { titles: ['Yesterday'], artists: ['The Beatles'], durationSec: 158 })
		).toBe(3);
		expect(findByName(folder, { titles: ['Yesterday'], artists: ['Otro'], durationSec: 160 })).toBe(
			4
		);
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
