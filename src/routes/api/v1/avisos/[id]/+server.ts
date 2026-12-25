import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fromCloud } from '#lib/server/media-api.ts';
import { wakeUpSounds } from '#lib/server/music/wake-up.ts';

/**
 * Whether the music of one of the family's alarms (#703) still sounds here: Seilide asks while it
 * rings, and once it does not, the alarm is over and its «buenos días» is said.
 */
export const GET: RequestHandler = async ({ request, params }) => {
	await fromCloud(request);
	const id = Number(params.id);
	if (!Number.isInteger(id)) error(400, 'Aviso no válido');
	return json({ sounds: await wakeUpSounds(id) });
};
