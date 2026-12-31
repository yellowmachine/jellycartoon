import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { consoleCards, favoritesCard } from '#lib/server/game-pages.ts';
import { gamesRoot } from '#lib/server/library/paths.ts';

/** The person's favourites and the consoles, to play in this browser (#405). Steam and RetroDECK open on the salon's PC. */
export const load: PageServerLoad = async ({ locals }) => {
	if (!gamesRoot) error(404, 'No hay carpeta de juegos (GAMES_DIR)');
	const [favorites, consoles] = await Promise.all([favoritesCard(locals.user!.id), consoleCards()]);
	return { systems: [...favorites, ...consoles] };
};
