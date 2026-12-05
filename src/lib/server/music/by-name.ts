import { and, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { track } from '#lib/server/db/schema.ts';
import type { HouseSong } from 'comun/music.ts';
import { nameIndex, placeSongs, type NameIndex } from './by-name-match.ts';

/** Built from one query, for a while: a list asked for twice in a few minutes does not ask again. */
const KEEP_MS = 5 * 60_000;
let names: { at: number; index: NameIndex } | null = null;

async function folderNames() {
	if (names && Date.now() - names.at < KEEP_MS) return names.index;
	const rows = await db
		.select({
			id: track.id,
			title: track.title,
			customTitle: track.customTitle,
			artist: track.artist,
			albumArtist: track.albumArtist,
			durationSec: track.durationSec
		})
		.from(track)
		.where(and(eq(track.status, 'ready'), eq(track.missing, false)));
	names = { at: Date.now(), index: nameIndex(rows) };
	return names.index;
}

/** As `placeSongs`, with the house's folder: asked only if a song is Seilide's (#700). */
export async function houseIds(songs: HouseSong[], start: number) {
	const needs = songs.some((s) => typeof s !== 'number');
	return placeSongs(songs, start, needs ? await folderNames() : new Map());
}
