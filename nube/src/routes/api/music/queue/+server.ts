import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { houseAsleep } from '#lib/server/house.ts';
import { countListened } from '#lib/server/music.ts';
import { rememberQueue, takeHandOver } from '#lib/server/music-now.ts';
import { parseQueueSave } from 'comun/music.ts';

/**
 * The player's queue (comun's music-queue), saved every few seconds while it plays. Here it is not
 * kept, nor brought back: the house counts from it what is listened to, for Estadísticas (#421).
 * The last one is remembered a moment, for a rule to take it to the house (#700); `enCasa`, it went
 * on there and this player stops.
 */
export const GET: RequestHandler = () => json(null);

export const POST: RequestHandler = async ({ request, locals }) => {
	const queue = parseQueueSave(await request.json().catch(() => null));
	if (!queue) error(400, 'Cola no válida');
	const userId = locals.user!.id;
	const session = locals.session!.id;
	if (takeHandOver(userId, session)) return json({ enCasa: true });
	rememberQueue(userId, locals.user!.email, session, queue);
	// Only «Tu música» on: nothing of the house's to count.
	if (!queue.trackIds.length && !queue.radio && !queue.podcast) return json({});
	try {
		await countListened(
			{ id: locals.user!.id, email: locals.user!.email },
			queue,
			locals.session!.id
		);
	} catch (problem) {
		// Without the house, or a house from before: the music goes on all the same.
		if (!houseAsleep(problem))
			console.warn('[música] No se pudo contar lo escuchado', String(problem));
	}
	// No `savedAt`: nothing kept, nothing to clear when the player closes.
	return json({});
};
