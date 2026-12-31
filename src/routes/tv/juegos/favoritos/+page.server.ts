import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { favoriteGames } from '#lib/server/game-favorites.ts';
import { gamesRoot } from '#lib/server/library/paths.ts';

/** The person's favourite games, of every console. */
export const load: PageServerLoad = async ({ locals }) => {
	if (!gamesRoot) error(404, 'No hay carpeta de juegos (GAMES_DIR)');
	return { games: await favoriteGames(locals.user!.id) };
};
