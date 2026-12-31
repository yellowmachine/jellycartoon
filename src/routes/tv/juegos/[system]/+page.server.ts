import type { PageServerLoad } from './$types';
import { houseConsolePage } from '#lib/server/game-pages.ts';

export const load: PageServerLoad = ({ params, locals }) =>
	houseConsolePage(params.system, locals.user!.id);
