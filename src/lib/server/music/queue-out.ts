import { eq, inArray } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { album, albumArtistName, track, trackArtist, trackTitle } from '#lib/server/db/schema.ts';
import { STATIONS } from 'comun/radio.ts';
import type { NamedSong } from 'comun/by-name.ts';
import { around, type HouseQueue } from 'comun/house-queue.ts';
import { getQueue } from './queue.ts';
import { queuedSongs } from './snapcast-queue.ts';
import { snapcastNowLive, snapcastQueue } from './snapcast.ts';

/**
 * What sounds in the house with its queue (#801), for this person to go on with it on their phone,
 * in Seilide (GET /api/v1/musica/cola): the speakers', everyone's, and the one their own browser
 * plays in the house's app. Podcasts and episodes are left out, and what Seilide itself sent to the
 * speakers (Oración).
 */

/** A browser playing saves every 15 s (music-queue): without news for longer, it has stopped. */
const SOUNDING_MS = 40_000;

/** Their names, in the order asked; one no longer there keeps its place, with none. */
async function namesOf(ids: number[]): Promise<NamedSong[]> {
	if (!ids.length) return [];
	const rows = await db
		.select({
			id: track.id,
			shown: trackTitle,
			title: track.title,
			shownArtist: trackArtist,
			artist: track.artist,
			shownAlbumArtist: albumArtistName,
			albumArtist: track.albumArtist,
			durationSec: track.durationSec
		})
		.from(track)
		// Those without an album too (Carpetas).
		.leftJoin(album, eq(album.id, track.albumId))
		.where(inArray(track.id, [...new Set(ids)]));
	const some = (names: (string | null)[]) => [
		...new Set(names.flatMap((n) => (n?.trim() ? [n.trim()] : [])))
	];
	const byId = new Map(
		rows.map((r): [number, NamedSong] => [
			r.id,
			{
				titles: some([r.shown, r.title]),
				artists: some([r.shownArtist, r.artist, r.shownAlbumArtist, r.albumArtist]),
				durationSec: r.durationSec
			}
		])
	);
	return ids.map((id) => byId.get(id) ?? { titles: [], artists: [], durationSec: null });
}

async function speakers(): Promise<HouseQueue | null> {
	const s = await snapcastNowLive();
	if (!s?.active || s.paused || s.episode) return null;
	const base = { where: 'altavoces', device: null, repeat: s.repeat } as const;
	if (s.radio)
		return {
			...base,
			radio: { uuid: s.radio.uuid, name: s.radio.name },
			songs: [],
			index: 0,
			positionSec: 0
		};
	// Seilide's own on the speakers, or something the app did not put on.
	if (!s.track || (s.track.src && !s.track.clip)) return null;
	const songs = queuedSongs(await snapcastQueue());
	if (!songs.ids.length) return null;
	const { list, index } = around(songs.ids, songs.index);
	return {
		...base,
		radio: null,
		songs: await namesOf(list),
		index,
		// The DJ speaking: the song after, from its start.
		positionSec: s.track.clip ? 0 : (s.positionSec ?? 0)
	};
}

async function browser(userId: string, now: number): Promise<HouseQueue | null> {
	const q = await getQueue(userId);
	if (!q?.playing || q.podcastEpisodeId !== null) return null;
	const since = now - q.updatedAt.getTime();
	if (since > SOUNDING_MS) return null;
	const base = { where: 'navegador', device: q.changedBy, repeat: q.repeat } as const;
	if (q.radioUuid) {
		const station = STATIONS.find((s) => s.uuid === q.radioUuid);
		if (!station) return null;
		return {
			...base,
			radio: { uuid: station.uuid, name: station.name },
			songs: [],
			index: 0,
			positionSec: 0
		};
	}
	if (!q.trackIds.length) return null;
	const { list, index } = around(q.trackIds, q.currentIndex);
	return {
		...base,
		radio: null,
		songs: await namesOf(list),
		index,
		positionSec: q.positionSec + Math.max(since, 0) / 1000
	};
}

/** Those sounding now: one failing (mpv gone meanwhile), the other all the same. */
export async function queuesFor(userId: string, now = Date.now()): Promise<HouseQueue[]> {
	const found = await Promise.allSettled([speakers(), browser(userId, now)]);
	return found.flatMap((f) => (f.status === 'fulfilled' && f.value ? [f.value] : []));
}

/**
 * Their browser asked to pause: told at its next save, 15 s away at most. In memory, for a little
 * longer than that: later, it would stop something they have put on since.
 */
const ASKED_MS = 30_000;
const asked = new Map<string, number>();

export const askToPause = (userId: string, now = Date.now()) => void asked.set(userId, now);

/** Whether it was asked; only once. */
export function askedToPause(userId: string, now = Date.now()) {
	const at = asked.get(userId);
	asked.delete(userId);
	return at !== undefined && now - at <= ASKED_MS;
}
