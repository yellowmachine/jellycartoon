import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { HouseProblem } from '#lib/server/house.ts';
import { catalog } from '#lib/server/music.ts';
import type { AlarmSong } from 'comun/alarms.ts';

/**
 * The house's songs, for an alarm that wakes with one (#703): asked only when «Canción» is chosen,
 * not with the Agenda. Each with the rest of its album after it, as by voice (find-song.ts in the
 * house), so that it rings the same set one way or the other.
 */
export const GET: RequestHandler = async ({ locals }) => {
	try {
		const albums = await catalog({ id: locals.user!.id, email: locals.user!.email });
		const songs: AlarmSong[] = albums.flatMap((a) =>
			a.tracks.map((t, i) => ({
				id: t.id,
				title: t.title,
				artist: t.artist || a.artist,
				album: a.title,
				then: a.tracks.slice(i + 1).map((n) => n.id)
			}))
		);
		return json(songs);
	} catch (problem) {
		if (problem instanceof HouseProblem) error(503, 'No se llega a la casa');
		throw problem;
	}
};
