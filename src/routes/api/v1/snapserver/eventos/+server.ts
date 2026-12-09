import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { snapcastEnabled } from '#lib/server/music/snapcast.ts';
import { fromPlugin, watchForPlugin } from '#lib/server/music/snapserver-plugin.ts';
import { sseResponse } from '#lib/server/sse.ts';

/**
 * What the house plays, as its snapserver is told it (#751, phase 2), live: for the control script
 * on its source (deploy/snapserver-plugin.ts), with its key. Public in hooks, as all of /api/v1:
 * checked here.
 */
export const GET: RequestHandler = ({ request }) => {
	if (!fromPlugin(request)) error(401, 'Clave no válida');
	if (!snapcastEnabled) error(404, 'No hay Snapcast configurado (MUSIC_MPV_SOCKET)');
	return sseResponse(request, watchForPlugin);
};
