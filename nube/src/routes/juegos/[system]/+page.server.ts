import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { kitchenOf } from '#lib/server/fridge.ts';
import { consoleGames } from '#lib/server/games.ts';
import { playsOwnGames } from '#lib/server/game-source.ts';
import { HouseProblem } from '#lib/server/house.ts';
import { ownConsoleGames } from '#lib/server/own-games.ts';

/** A console's games; their boxes, as they are shown (/api/juegos/caratulas). */
export const load: PageServerLoad = async ({ params, locals }) => {
	const who = locals.user!;
	// The family's bucket (#564).
	if (await playsOwnGames(who.id)) {
		const { familyId } = await kitchenOf(who.id);
		return ownConsoleGames(familyId, params.system);
	}
	try {
		return await consoleGames(who, params.system);
	} catch (err) {
		if (err instanceof HouseProblem) error(err.status === 404 ? 404 : 502, err.message);
		throw err;
	}
};
