import { describe, expect, test } from 'bun:test';
import { bestSong, songThenAlbum, type SongRow } from './find-song-match.ts';

const row = (
	id: number,
	title: string,
	artist: string,
	albumId: number | null,
	number: number
): SongRow => ({
	id,
	title,
	customTitle: null,
	artist,
	albumArtist: null,
	albumId,
	number
});

const rows = [
	row(3, 'Five Circles', 'Vangelis', 1, 2),
	row(2, 'Titles', 'Vangelis', 1, 1),
	row(4, 'Abraham’s Theme', 'Vangelis', 1, 3),
	row(5, 'Titles (Remix)', 'Otro', 2, 1),
	row(6, 'Héroe de leyenda', 'Héroes del Silencio', null, 1)
];

describe('a song by name for an alarm (#703)', () => {
	test('the same title first, by the artist said; accents and case aside', () => {
		expect(bestSong(rows, 'titles', 'vangelis')?.id).toBe(2);
		expect(bestSong(rows, 'Titles', '')?.id).toBe(2);
		expect(bestSong(rows, 'titles', 'otro')?.id).toBe(5);
		expect(bestSong(rows, 'heroe de leyenda', '')?.id).toBe(6);
		expect(bestSong(rows, 'Carros de fuego', 'Vangelis')).toBeNull();
	});

	test('then the rest of its album, in order', () => {
		expect(songThenAlbum(rows, rows[1]!)).toEqual([2, 3, 4]);
		expect(songThenAlbum(rows, rows[0]!)).toEqual([3, 4]);
		expect(songThenAlbum(rows, rows[4]!)).toEqual([6]);
	});
});
