import { fold, type HouseSong } from 'comun/music.ts';

/**
 * The house's songs by their title and artist (#700): Seilide's «Tu música» has its own songs, and
 * the same one may be in the house's folder too. Not a search: the same title, accents and case
 * aside, by the same artist (the track's or its album's); among several, the closest in length.
 * Apart from the database (by-name.ts), to be tested.
 */

export interface Named {
	id: number;
	artists: string[];
	durationSec: number | null;
}

export type NameIndex = Map<string, Named[]>;

/** The folder's songs by title: the one shown and the one tagged, either may be Seilide's. */
export function nameIndex(
	rows: {
		id: number;
		title: string;
		customTitle?: string | null;
		artist: string | null;
		albumArtist?: string | null;
		durationSec: number | null;
	}[]
): NameIndex {
	const map: NameIndex = new Map();
	for (const r of rows) {
		const named = {
			id: r.id,
			artists: [r.artist, r.albumArtist].flatMap((a) => (a?.trim() ? [fold(a.trim())] : [])),
			durationSec: r.durationSec
		};
		const titles = new Set(
			[r.customTitle, r.title].flatMap((t) => (t?.trim() ? [fold(t.trim())] : []))
		);
		for (const title of titles) map.set(title, [...(map.get(title) ?? []), named]);
	}
	return map;
}

/** One of the house's, by name; null, none. */
export function findByName(
	map: NameIndex,
	song: { title: string; artist: string; durationSec: number | null }
) {
	const artist = fold(song.artist.trim());
	const same = (map.get(fold(song.title.trim())) ?? []).filter(
		(n) => !artist || n.artists.includes(artist)
	);
	if (!same.length) return null;
	const off = (n: Named) =>
		song.durationSec === null || n.durationSec === null
			? Number.MAX_SAFE_INTEGER
			: Math.abs(n.durationSec - song.durationSec);
	return same.reduce((best, n) => (off(n) < off(best) ? n : best)).id;
}

/**
 * The songs as the house's ids, in order, and where `start` lands among them: the same song, or
 * the next one found (`fromStart`: from its beginning, not where the phone was). `missing`, those
 * of Seilide's not found.
 */
export function placeSongs(songs: HouseSong[], start: number, map: NameIndex) {
	const ids: number[] = [];
	let missing = 0;
	let at = -1;
	let fromStart = false;
	for (const [i, s] of songs.entries()) {
		const id = typeof s === 'number' ? s : s.title ? findByName(map, s) : null;
		if (id === null) {
			missing++;
			if (i === start) fromStart = true;
			continue;
		}
		if (at < 0 && i >= start) at = ids.length;
		ids.push(id);
	}
	return { ids, start: Math.max(at, 0), fromStart: fromStart || at < 0, missing };
}
