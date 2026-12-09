import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { doPluginRequest, fromPlugin } from '#lib/server/music/snapserver-plugin.ts';

/**
 * What its snapserver asks of the house's music (#751, phase 2): pause, go on, next, previous,
 * stop, a point in the track, shuffle and repeat; passed on by the control script with its key.
 */
export const POST: RequestHandler = async ({ request }) => {
	if (!fromPlugin(request)) error(401, 'Clave no válida');
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const why = await doPluginRequest(body?.method, body?.params);
	return json(why ? { problem: why } : { ok: true });
};
