import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { cloudPerson } from '#lib/server/media-api.ts';
import { askToPause, queuesFor } from '#lib/server/music/queue-out.ts';
import type { HouseQueues } from 'comun/house-queue.ts';

/**
 * What sounds in the house with its queue, for Seilide's «Seguir aquí» (#801), in a grown-up's name
 * (`cloudPerson`: not a child). And `pause`, once it sounds there, for their own browser in the
 * house's app; the speakers', by /api/v1/musica/snapcast.
 */
export const GET: RequestHandler = async ({ request }) => {
	const person = await cloudPerson(request);
	return json({ queues: await queuesFor(person.id) } satisfies HouseQueues);
};

export const POST: RequestHandler = async ({ request }) => {
	const person = await cloudPerson(request);
	const body = await request.json().catch(() => null);
	if (body?.action !== 'pause') error(400, 'Orden no válida');
	askToPause(person.id);
	return json({ ok: true });
};
