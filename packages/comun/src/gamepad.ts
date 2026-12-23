/**
 * The gamepad in use: the first whose buttons the browser knows (the «standard» mapping), or the
 * first there is. A flight stick or a keyboard that says it is a gamepad may come before it. The
 * emulator's frame (emulador.html) chooses the same way.
 */
export function firstGamepad(): Gamepad | undefined {
	const pads = navigator.getGamepads().filter((p) => p?.connected) as Gamepad[];
	return pads.find((p) => p.mapping === 'standard') ?? pads[0];
}
