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
 * Which model a gamepad is, the same in every browser: its USB `vendor:product`, which Chromium
 * writes as «Name (STANDARD GAMEPAD Vendor: 054c Product: 09cc)» and Firefox as «054c-09cc-Name»,
 * without leading zeros in some systems. Without them (XInput on Windows), its whole id. Two of the
 * same model are the same here. The emulator's frame (emulador.html) has the same.
 */
export function gamepadKey(id: string) {
	const [, vendor, product] =
		/Vendor: ([0-9a-f]{1,4}) Product: ([0-9a-f]{1,4})/i.exec(id) ??
		/^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(id) ??
		[];
	if (!vendor || !product || !(parseInt(vendor, 16) || parseInt(product, 16))) return id;
	return `${vendor.padStart(4, '0')}:${product.padStart(4, '0')}`.toLowerCase();
}

/** Its name to be read, without what each browser adds to it. */
export function gamepadName(id: string) {
	const name = id
		.replace(/\s*\((?:[^()]*(?:Vendor:|STANDARD GAMEPAD)[^()]*)\)\s*$/i, '')
		.replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/i, '')
		.replace(/\s+/g, ' ')
		.trim();
	return name || 'Mando sin nombre';
}

/**
 * The gamepads a game's menu listens to: the one in use, and the house's main one (its key) if it
 * is another, as it may not be a «standard» one.
 */
export function menuGamepads(main?: string | null): Gamepad[] {
	const first = firstGamepad();
	const pads = first ? [first] : [];
	if (!main || (first && gamepadKey(first.id) === main)) return pads;
	const other = navigator.getGamepads().find((p) => p?.connected && gamepadKey(p.id) === main);
	return other ? [...pads, other] : pads;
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
