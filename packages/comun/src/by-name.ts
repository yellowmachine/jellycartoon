import { fold } from './music.ts';

/**
 * The same song in the house's folder and in Seilide's «Tu música», found by its title and artist
 * (#700 to the house, #801 to Seilide): each has its own ids. Not a search: the same title, accents
 * and case aside, by the same artist (the track's or its album's); among several, the closest in
 * length.
 */

/** A song by all it goes by: the title shown and the one tagged, its artist and its album's. */
export interface NamedSong {
	titles: string[];
	artists: string[];
	durationSec: number | null;
}

interface Named {
	id: number;
	artists: string[];
	durationSec: number | null;
}

export type NameIndex = Map<string, Named[]>;

/** What there is of them, folded, each once. */
const folded = (names: (string | null | undefined)[]) => [
	...new Set(names.flatMap((n) => (n?.trim() ? [fold(n.trim())] : [])))
];

/** The songs to look among, by title. */
export function nameIndex(
	rows: {
		id: number;
		titles: (string | null | undefined)[];
		artists: (string | null | undefined)[];
		durationSec: number | null;
	}[]
): NameIndex {
	const map: NameIndex = new Map();
	for (const r of rows) {
		const named = { id: r.id, artists: folded(r.artists), durationSec: r.durationSec };
		for (const title of folded(r.titles)) {
			const same = map.get(title);
			if (same) same.push(named);
			else map.set(title, [named]);
		}
	}
	return map;
}

/** Its id among them; null, none. Without an artist, by its title alone. */
export function findByName(map: NameIndex, song: NamedSong): number | null {
	const artists = folded(song.artists);
	const same = folded(song.titles)
		.flatMap((title) => map.get(title) ?? [])
		.filter((n) => !artists.length || n.artists.some((a) => artists.includes(a)));
	if (!same.length) return null;
	const off = (n: Named) =>
		song.durationSec === null || n.durationSec === null
			? Number.MAX_SAFE_INTEGER
			: Math.abs(n.durationSec - song.durationSec);
	return same.reduce((best, n) => (off(n) < off(best) ? n : best)).id;
}
