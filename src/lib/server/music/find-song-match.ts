import { fold } from 'comun/music.ts';

/**
 * A song of the house's folder by what was said (#703: «despiértame con Titles, de Vangelis»): its
 * title the same, then starting so, then having it; by that artist if said (the track's or its
 * album's). Apart from the database (find-song.ts), to be tested.
 */

export interface SongRow {
	id: number;
	title: string;
	customTitle: string | null;
	artist: string | null;
	albumArtist: string | null;
	albumId: number | null;
	number: number | null;
}

const clean = (text: string) => fold(text).replace(/\s+/g, ' ').trim();

/** How well its title says it: 3 the same, 2 starting so, 1 having it, 0 not. */
function titleScore(row: SongRow, song: string) {
	let best = 0;
	for (const t of [row.customTitle, row.title]) {
		if (!t) continue;
		const title = clean(t);
		best = Math.max(
			best,
			title === song ? 3 : title.startsWith(song) ? 2 : title.includes(song) ? 1 : 0
		);
	}
	return best;
}

/** The best one for it, or null. */
export function bestSong(rows: SongRow[], song: string, artist: string) {
	const wanted = clean(song);
	const by = clean(artist);
	if (!wanted) return null;
	let best: { row: SongRow; score: number } | null = null;
	for (const row of rows) {
		const score = titleScore(row, wanted);
		if (!score) continue;
		if (by && ![row.artist, row.albumArtist].some((a) => a && clean(a).includes(by))) continue;
		if (!best || score > best.score) best = { row, score };
	}
	return best?.row ?? null;
}

/** It, and after it the rest of its album in order: what plays until it is stopped. */
export function songThenAlbum(rows: SongRow[], song: SongRow) {
	if (song.albumId === null) return [song.id];
	const album = rows
		.filter((r) => r.albumId === song.albumId)
		.sort((a, b) => (a.number ?? 0) - (b.number ?? 0) || a.id - b.id);
	const at = album.findIndex((r) => r.id === song.id);
	return album.slice(at).map((r) => r.id);
}
