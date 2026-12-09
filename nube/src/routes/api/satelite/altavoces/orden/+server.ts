import { error, json } from '@sveltejs/kit';
import type { SnapOrderResult } from 'comun/snap-control.ts';
import type { RequestHandler } from './$types';
import { speakerOrderAnswered } from '#lib/server/speakers-satellite.ts';
import { satelliteRequest } from '#lib/server/satellites.ts';

/** A satellite's answer to an order on its snapserver (#751): done, or why not. */
export const POST: RequestHandler = async ({ request }) => {
	const { satellite } = await satelliteRequest(request);
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (typeof body?.id !== 'string' || body.id.length > 100) error(400, 'Falta cuál');
	const result: SnapOrderResult = { id: body.id };
	if (typeof body.problem === 'string' && body.problem) result.problem = body.problem.slice(0, 300);
	if (!speakerOrderAnswered(satellite.id, result)) error(404, 'Esa orden no es suya');
	return json({ ok: true });
};
