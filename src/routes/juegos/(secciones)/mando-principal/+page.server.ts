import type { Actions, PageServerLoad } from './$types';
import { chooseGamepad, gamepadsPage } from '#lib/server/game-gamepads.ts';

/** Which gamepad is player 1 in the house's games: for all of them, and each console's. */
export const load: PageServerLoad = () => gamepadsPage();

export const actions: Actions = {
	set: ({ request }) => chooseGamepad(request)
};
