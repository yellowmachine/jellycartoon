import { error, fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { gamepadIn, readGamepad, type MainGamepad } from 'comun/game-gamepads.ts';
import { ALL, systemScope } from 'comun/game-shaders.ts';
import { db } from '#lib/server/db/index.ts';
import { gameGamepad } from '#lib/server/db/schema.ts';
import { allGames, SYSTEMS } from '#lib/server/games.ts';
import { gamesRoot } from '#lib/server/library/paths.ts';

/** Every main gamepad chosen, by where: for all, or a console's. */
async function gamepads(): Promise<Record<string, MainGamepad>> {
	const rows = await db.select().from(gameGamepad);
	return Object.fromEntries(rows.map(({ scope, gamepad, name }) => [scope, { gamepad, name }]));
}

/** Which one is player 1 in a console's games, if one was chosen. */
export const gamepadFor = async (system: string) =>
	gamepadIn(await gamepads(), system)?.gamepad ?? null;

/** What the page to choose them shows, in the TV view and in /juegos. */
export async function gamepadsPage() {
	if (!gamesRoot) error(404, 'No hay carpeta de juegos (GAMES_DIR)');
	const [withGames, set] = await Promise.all([allGames(), gamepads()]);
	const listed = new Set(withGames.map((s) => s.id));
	// One whose games are gone keeps its own, to be seen and taken off.
	const others = Object.keys(SYSTEMS).filter((id) => !listed.has(id) && set[systemScope(id)]);
	return {
		all: set[ALL] ?? null,
		systems: [...listed, ...others].map((id) => ({
			id,
			name: SYSTEMS[id].name,
			gamepad: set[systemScope(id)] ?? null
		}))
	};
}

/** One for all or a console, as its form sends it; empty, the one above. */
export async function chooseGamepad(request: Request) {
	const form = await request.formData();
	const system = String(form.get('system') ?? '');
	if (system && !Object.hasOwn(SYSTEMS, system)) error(404, 'Consola desconocida');
	const scope = system ? systemScope(system) : ALL;
	const text = String(form.get('gamepad') ?? '');
	if (!text) {
		await db.delete(gameGamepad).where(eq(gameGamepad.scope, scope));
		return;
	}
	const chosen = readGamepad(text);
	if (!chosen) return fail(400, { message: 'Ese mando no se ha podido leer' });
	await db
		.insert(gameGamepad)
		.values({ scope, ...chosen })
		.onConflictDoUpdate({ target: gameGamepad.scope, set: chosen });
}
