import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fromCloud } from '#lib/server/media-api.ts';
import { findSong } from '#lib/server/music/find-song.ts';

/**
 * A song of the house's by name, for one of Seilide's alarms (#703): its id and the rest of its
 * album after it, and how it is called; 404, none.
 */
export const POST: RequestHandler = async ({ request }) => {
	await fromCloud(request);
	const body = await request.json().catch(() => null);
	const song = typeof body?.song === 'string' ? body.song.trim().slice(0, 200) : '';
	const artist = typeof body?.artist === 'string' ? body.artist.trim().slice(0, 200) : '';
	if (!song) error(400, 'Falta la canción');
	const found = await findSong(song, artist);
	if (!found) error(404, 'No está en la música de casa');
	return json(found);
};
