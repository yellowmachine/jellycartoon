import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { personOf } from '#lib/server/agenda/agenda.ts';
import { placeName, soonAlarms } from '#lib/server/alarms/alarms.ts';
import { kitchenOf } from '#lib/server/fridge.ts';
import { familySatellites } from '#lib/server/satellites.ts';

/**
 * The alarms this person sees (the house's and theirs) that sound within the hour, for the banner
 * on every page: it shows them from 5 minutes before (comun's AlarmBanner, by its own clock), with
 * «Esta vez no». An hour, so that it is not asked every minute.
 */
export const GET: RequestHandler = async ({ locals }) => {
	const k = await kitchenOf(locals.user!.id);
	const soon = await soonAlarms(k, await personOf(k, locals.user!.id), 60 * 60_000);
	const satellites = soon.some((a) => a.place !== 'casa') ? await familySatellites(k.familyId) : [];
	return json(
		soon.map((a) => ({
			id: a.id,
			label: a.label,
			where: placeName(a.place, satellites),
			at: a.nextAt
		}))
	);
};
