import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { setFavorite } from '#lib/server/game-favorites.ts';

const set =
	(on: boolean): RequestHandler =>
	async ({ params, locals }) => {
		const id = Number(params.gameId);
		if (!Number.isInteger(id) || !(await setFavorite(locals.user!.id, id, on)))
			error(404, 'Juego no encontrado');
		return json({ ok: true });
	};

/** One of the person's favourite games, from its page. */
export const PUT = set(true);
/** Not any more, with any of its versions. */
export const DELETE = set(false);
