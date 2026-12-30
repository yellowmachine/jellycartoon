import { error, json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { fileResponse } from 'comun/server/file-response.ts';
import { db } from '#lib/server/db/index.ts';
import { game } from '#lib/server/db/schema.ts';
import { clipFile, savePlayedClip } from '#lib/server/game-clips.ts';
import { log } from '#lib/server/log.ts';

/** Ten seconds at the player's 4 Mbps, with room to spare. */
const MAX_BYTES = 9 * 1024 * 1024;

/** A game's few seconds of video (#817); its address changes with it (`v`). */
export const GET: RequestHandler = async ({ params, request }) =>
	fileResponse(request, clipFile(Number(params.id)), 'video/mp4', 'private, max-age=86400');

/** Of someone playing it (GamePlayer.svelte), over the one there was. */
export const POST: RequestHandler = async ({ params, url, request }) => {
	const id = Number(params.id);
	if (!Number.isInteger(id)) error(404, 'Juego no encontrado');
	const [row] = await db.select({ id: game.id }).from(game).where(eq(game.id, id));
	if (!row) error(404, 'Juego no encontrado');
	const aspect = Number(url.searchParams.get('aspecto'));
	if (!(aspect > 0.3 && aspect < 4)) error(400, 'Falta la proporción de la imagen');
	const video = new Uint8Array(await request.arrayBuffer());
	if (!video.length || video.length > MAX_BYTES) error(400, 'No es un vídeo');
	try {
		await savePlayedClip(id, video, aspect);
	} catch (problem) {
		log.warn('juegos', 'No se pudo guardar el vídeo de una partida', {
			gameId: id,
			error: problem
		});
		error(400, 'No se pudo leer el vídeo');
	}
	return json({ ok: true });
};
