import { and, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { track } from '#lib/server/db/schema.ts';
import { bestSong, songThenAlbum } from './find-song-match.ts';

/**
 * A song by name for an alarm (#703): its id and the rest of its album after it, and how it is
 * called, to say it; null, none. Looked for once, when the alarm is set.
 */
export async function findSong(song: string, artist: string) {
	const rows = await db
		.select({
			id: track.id,
			title: track.title,
			customTitle: track.customTitle,
			artist: track.artist,
			albumArtist: track.albumArtist,
			albumId: track.albumId,
			number: track.number
		})
		.from(track)
		.where(and(eq(track.status, 'ready'), eq(track.missing, false)));
	const found = bestSong(rows, song, artist);
	if (!found) return null;
	const by = found.artist ?? found.albumArtist;
	return {
		trackIds: songThenAlbum(rows, found),
		title: `${found.customTitle ?? found.title}${by ? `, de ${by}` : ''}`
	};
}
