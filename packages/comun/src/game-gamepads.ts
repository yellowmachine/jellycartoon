import { ALL, systemScope } from 'comun/game-shaders.ts';

/** The house's main gamepad, player 1 in its games: which model, and its name to be read. */
export interface MainGamepad {
	/** gamepadKey (gamepad.ts). */
	gamepad: string;
	name: string;
}

/** The one for a console's games: its own, else the one for all, else none («Automático»). */
export const gamepadIn = (set: Record<string, MainGamepad>, system: string) =>
	set[systemScope(system)] ?? set[ALL] ?? null;

/** What the page sends when one is chosen; null if it is not one. */
export function readGamepad(text: string): MainGamepad | null {
	try {
		const { gamepad, name } = JSON.parse(text);
		const fits = (value: unknown, most: number) =>
			typeof value === 'string' && value.trim() !== '' && value.length <= most;
		return fits(gamepad, 300) && fits(name, 300) ? { gamepad, name } : null;
	} catch {
		return null;
	}
}
