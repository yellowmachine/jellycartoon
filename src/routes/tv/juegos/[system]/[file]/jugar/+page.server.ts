import type { PageServerLoad } from './$types';
import { housePlayerPage } from '#lib/server/game-pages.ts';

export const load: PageServerLoad = ({ params, locals }) =>
	housePlayerPage(params, locals.user!.id);
