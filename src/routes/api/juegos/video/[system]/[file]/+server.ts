import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fileResponse } from 'comun/server/file-response.ts';
import { clipOf } from '#lib/server/game-clips.ts';

/**
 * A game's video by its console and file (#817), for its card, which does not know whether it has
 * one: asked for when it has had the focus for a moment. Revalidated, as another may take its place.
 */
export const GET: RequestHandler = async ({ params, request }) => {
	const file = await clipOf(params.system, params.file);
	if (!file) error(404, 'Este juego no tiene vídeo');
	return fileResponse(request, file, 'video/mp4', 'private, no-cache');
};
