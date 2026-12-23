import { error, json } from '@sveltejs/kit';
import { isAdmin } from '#lib/server/app-settings.ts';
import { isKid } from '#lib/server/kids.ts';
import { BOOT, underWay } from '#lib/server/restart.ts';
import type { RequestHandler } from './$types';

/**
 * For Ajustes → Reiniciar: which run of the app answers (another one: it has restarted) and, with
 * `?en-marcha`, what is under way.
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user || isKid(locals.user) || !(await isAdmin(locals.user.id)))
		error(404, 'No encontrado');
	return json({
		boot: BOOT,
		underWay: url.searchParams.has('en-marcha') ? await underWay() : []
	});
};
