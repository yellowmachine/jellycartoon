import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { personOf } from '#lib/server/agenda/agenda.ts';
import { canTouch, skipAlarm } from '#lib/server/alarms/alarms.ts';
import { kitchenOf } from '#lib/server/fridge.ts';

/**
 * «Esta vez no», from the banner minutes before it sounds: its next time passed by (one that does
 * not repeat, over). One this person sees.
 */
export const POST: RequestHandler = async ({ params, locals }) => {
	const k = await kitchenOf(locals.user!.id);
	const id = Number(params.id);
	if (!Number.isInteger(id) || !(await canTouch(k, id, await personOf(k, locals.user!.id))))
		error(404, 'No encontrado');
	await skipAlarm(k, id);
	return new Response(null, { status: 204 });
};
