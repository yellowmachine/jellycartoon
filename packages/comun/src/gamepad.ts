/** Retro Games' Atari CX wireless joystick (its receiver's USB ids), as each browser writes them. */
const ATARI_JOYSTICK = /0e6a.*4011/i;

/** Which gamepad goes first: the lowest. The emulator's frame (emulador.html) has the same. */
function rank(pad: Gamepad) {
	if (pad.mapping === 'standard') return 0;
	if (ATARI_JOYSTICK.test(pad.id)) return 1;
	return pad.buttons.length > 1 ? 2 : 3;
}

/**
 * The gamepad in use: the first whose buttons the browser knows (the «standard» mapping); without
 * one, the Atari joystick, and then any other with buttons. A flight stick or a keyboard that says
 * it is a gamepad may come before it.
 */
export function firstGamepad(): Gamepad | undefined {
	const pads = navigator.getGamepads().filter((p) => p?.connected) as Gamepad[];
	return pads.sort((a, b) => rank(a) - rank(b))[0];
}

/**
 * The directions of a gamepad's left stick past `far`, as the cross. None until it has been seen at
 * its centre: the Atari joystick's receiver says up and left until the joystick, still off, first
 * moves. One of these for each who watches.
 */
export function stickDirections(far: number) {
	let centred = '';
	return (pad: Gamepad): ('up' | 'down' | 'left' | 'right')[] => {
		const [x = 0, y = 0] = pad.axes;
		const name = `${pad.id}_${pad.index}`;
		if (Math.abs(x) < far && Math.abs(y) < far) centred = name;
		if (centred !== name) return [];
		return [
			...(y < -far ? (['up'] as const) : []),
			...(y > far ? (['down'] as const) : []),
			...(x < -far ? (['left'] as const) : []),
			...(x > far ? (['right'] as const) : [])
		];
	};
}
