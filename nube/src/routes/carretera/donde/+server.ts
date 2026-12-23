import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isLngLat } from 'comun/road.ts';
import { kitchenOf } from '#lib/server/fridge.ts';
import { orsFor } from '#lib/server/road/ors.ts';

/** What is at `lon`/`lat`, to tell the tow truck (#794): `{ label }`, null if nothing is known. */
export const GET: RequestHandler = async ({ url, locals }) => {
	const at = [
		Number(url.searchParams.get('lon') ?? NaN),
		Number(url.searchParams.get('lat') ?? NaN)
	];
	if (!isLngLat(at)) error(400, 'Falta dónde estás');
	const { whereIs, orsMessage } = orsFor(await kitchenOf(locals.user!.id));
	try {
		return json({ label: await whereIs(at) });
	} catch (err) {
		error(502, orsMessage(err, 'saber dónde estás'));
	}
};
