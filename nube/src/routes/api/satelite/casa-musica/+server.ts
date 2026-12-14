import { error, json } from '@sveltejs/kit';
import type { HouseCallResult } from 'comun/house-call.ts';
import type { RequestHandler } from './$types';
import { houseCallAnswered } from '#lib/server/music-house.ts';
import { satelliteRequest } from '#lib/server/satellites.ts';

/** A satellite's answer to a call to the music house (#762): what it said, or why not reached. */
export const POST: RequestHandler = async ({ request }) => {
	const { satellite } = await satelliteRequest(request);
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (typeof body?.id !== 'string' || body.id.length > 100) error(400, 'Falta cuál');
	const result: HouseCallResult = { id: body.id };
	if (Number.isInteger(body.status)) {
		result.status = body.status as number;
		result.body = body.body ?? null;
	} else
		result.problem =
			typeof body.problem === 'string' && body.problem
				? body.problem.slice(0, 300)
				: 'La casa de música no contesta';
	if (!houseCallAnswered(satellite.id, result)) error(404, 'Esa llamada no es suya');
	return json({ ok: true });
};
