import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { kitchenOf } from '#lib/server/fridge.ts';
import { hasHouse } from '#lib/server/house.ts';
import { houseOffers, pauseHouse } from '#lib/server/house-queue.ts';

/**
 * «Seguir aquí» (#801): what sounds in the house, ready to go on here; and, once it does, the house
 * paused, or on again («Que siga también en casa»). Children do not have it (kids.ts).
 */
export const GET: RequestHandler = async ({ locals }) => {
	const who = { id: locals.user!.id, email: locals.user!.email };
	if (!(await hasHouse(who.id))) return json([]);
	const k = await kitchenOf(who.id);
	return json(await houseOffers(who, k.familyId));
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const body = await request.json().catch(() => null);
	const { where, action } = body ?? {};
	const ok =
		(where === 'altavoces' && (action === 'pause' || action === 'resume')) ||
		(where === 'navegador' && action === 'pause');
	if (!ok) error(400, 'Orden no válida');
	const why = await pauseHouse({ id: locals.user!.id, email: locals.user!.email }, where, action);
	if (why) error(502, why);
	return json({ ok: true });
};
