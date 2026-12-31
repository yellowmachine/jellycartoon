import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { consoleCards, favoritesCard } from '#lib/server/game-pages.ts';
import { gamesRoot, steamRoot } from '#lib/server/library/paths.ts';
import { retrodeckEnabled } from '#lib/server/retrodeck.ts';
import { steamGames, steamPictureUrl } from '#lib/server/steam.ts';

/**
 * The person's favourites, if any; one card per console with games, and Steam's last; their games are on their own page. Then
 * RetroDECK's, which opens it on the PC with the screen.
 */
export const load: PageServerLoad = async ({ locals }) => {
	if (!gamesRoot && !steamRoot) error(404, 'No hay carpeta de juegos (GAMES_DIR ni STEAM_DIR)');
	const [favorites, consoles, steam] = await Promise.all([
		gamesRoot ? favoritesCard(locals.user!.id) : [],
		gamesRoot ? consoleCards() : [],
		steamGames()
	]);
	return {
		/** The page to choose the main one, for the games played here: not Steam's. */
		gamepads: Boolean(gamesRoot),
		retrodeck: await retrodeckEnabled(),
		systems: [
			...favorites,
			...consoles,
			...(steam.length
				? [
						{
							id: 'steam',
							name: 'Steam',
							count: steam.length,
							images: steam.slice(0, 6).map((g) => steamPictureUrl(g.appid, 'caratula'))
						}
					]
				: [])
		]
	};
};
