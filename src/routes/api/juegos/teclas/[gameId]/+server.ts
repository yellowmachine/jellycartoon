import { error, json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.ts';
import { game } from '#lib/server/db/schema.ts';
import { isGameKeys } from 'comun/game-keys.ts';
import { SYSTEMS } from '#lib/server/games.ts';

/**
 * An old computer's game's keys on the gamepad (Amstrad, Spectrum), for the whole house, chosen in
 * its menu while playing (GamePlayer); null, the usual ones (QAOP and space).
 */
export const PUT: RequestHandler = async ({ params, request }) => {
	const { keys } = await request.json().catch(() => ({}));
	const [row] = await db
		.select({ id: game.id, system: game.system })
		.from(game)
		.where(eq(game.id, Number(params.gameId)));
	if (!row) error(404, 'Juego no encontrado');
	const keyboard = SYSTEMS[row.system]?.keyboard;
	if (!keyboard) error(400, 'Ese juego no es de un ordenador');
	if (keys !== null && !isGameKeys(keyboard, keys)) error(400, 'Esas teclas no valen');
	await db.update(game).set({ keys }).where(eq(game.id, row.id));
	return json({ ok: true });
};
