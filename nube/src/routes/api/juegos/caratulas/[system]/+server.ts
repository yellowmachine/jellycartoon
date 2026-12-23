import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { askedFiles } from 'comun/game-list.ts';
import { kitchenOf } from '#lib/server/fridge.ts';
import { playsOwnGames } from '#lib/server/game-source.ts';
import { consoleCovers } from '#lib/server/games.ts';
import { HouseProblem } from '#lib/server/house.ts';
import { ownCovers } from '#lib/server/own-games.ts';

/** The boxes of the games shown now (`files`), by file, of the family's bucket or of the house. */
export const POST: RequestHandler = async ({ params, request, locals }) => {
	const who = locals.user!;
	const files = askedFiles(await request.json().catch(() => null));
	if (!files.length) return json({ covers: {}, retryAfter: null });
	if (await playsOwnGames(who.id)) {
		const { familyId } = await kitchenOf(who.id);
		return json(await ownCovers(familyId, params.system, files));
	}
	try {
		return json(await consoleCovers(who, params.system, files));
	} catch (err) {
		if (err instanceof HouseProblem) error(502, err.message);
		throw err;
	}
};
