import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { kitchenOf } from '#lib/server/fridge.ts';
import { HOMES, type Home } from '#lib/house-queue.ts';
import { houseOffers, pauseHouse } from '#lib/server/house-queue.ts';

/**
 * «Seguir aquí» (#801): what sounds in the house, ready to go on here; and, once it does, the house
 * paused, or on again («Que siga también en casa»). `casa`, which one: the house or the music house. Children do not have it (kids.ts).
 */
const isHome = (home: unknown): home is Home => HOMES.includes(home as Home);

export const GET: RequestHandler = async ({ url, locals }) => {
	const home = url.searchParams.get('casa') ?? 'casa';
	if (!isHome(home)) error(400, 'Casa no válida');
	const who = { id: locals.user!.id, email: locals.user!.email };
	const k = await kitchenOf(who.id);
	return json(await houseOffers(who, k.familyId, home));
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const body = await request.json().catch(() => null);
	const { home, where, action } = body ?? {};
	const ok =
		(where === 'altavoces' && (action === 'pause' || action === 'resume')) ||
		(where === 'navegador' && action === 'pause');
	if (!ok || !isHome(home)) error(400, 'Orden no válida');
	const who = { id: locals.user!.id, email: locals.user!.email };
	const k = await kitchenOf(who.id);
	const why = await pauseHouse(who, k.familyId, { home, where }, action);
	if (why) error(502, why);
	return json({ ok: true });
};
