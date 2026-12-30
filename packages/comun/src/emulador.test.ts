import { expect, test } from 'bun:test';
import html from 'comun/emulador.html' with { type: 'text' };
import { gamepadKey } from 'comun/gamepad.ts';

/**
 * Who is player 1 (emulador.html): the page's own script, run without a game, with EmulatorJS'
 * part in this made up as in its 4.2.3.
 */
const script = /<script>([\s\S]*)<\/script>/.exec(String(html))![1]!;

const PS4 = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)';
const XBOX = 'Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)';
const ATARI = 'Atari CX Wireless Controller (Vendor: 0e6a Product: 4011)';

interface Pad {
	id: string;
	index: number;
	mapping: string;
	connected: boolean;
	axes: number[];
	buttons: { pressed: boolean }[];
}
const pad = (id: string, index: number, axes = [0, 0]): Pad => ({
	id,
	index,
	mapping: id.includes('STANDARD') ? 'standard' : '',
	connected: true,
	axes,
	buttons: Array.from({ length: 16 }, () => ({ pressed: false }))
});

function start(pads: (Pad | null)[], main?: string) {
	const page = new Function(
		'location',
		'navigator',
		'document',
		'window',
		'parent',
		'addEventListener',
		'requestAnimationFrame',
		'setInterval',
		`${script}; return { adaptPads, givePlayers, gamepads, padKey };`
	)(
		{ search: main ? `?${new URLSearchParams({ gamepad: main })}` : '' },
		{ getGamepads: () => pads },
		{ getElementById: () => ({ style: {} }) },
		{ EJS_core: 'nes' },
		{},
		() => {},
		() => {},
		() => {}
	);
	const listeners: Record<string, (event: unknown) => void> = {};
	const known: Pad[] = pads.filter((p) => p !== null);
	const menu: (() => void)[] = [];
	const released: number[] = [];
	const emulator = {
		controls: [{ 0: {} }],
		gamepadSelection: ['', '', '', ''],
		gamepadLabels: [{ addEventListener: (_: string, run: () => void) => menu.push(run) }],
		updateGamepadLabels() {},
		gameManager: { simulateInput: (_: number, button: number) => released.push(button) },
		gamepad: {
			gamepads: known,
			buttonLabels: {},
			getGamepads: () => pads,
			dispatchEvent() {},
			on: (name: string, run: (event: unknown) => void) => (listeners[name] = run),
			terminate() {},
			loop() {}
		}
	};
	page.adaptPads(emulator);
	page.givePlayers(emulator);
	const look = () => void emulator.gamepad.getGamepads();
	look();
	return {
		page,
		released,
		look,
		players: emulator.gamepadSelection,
		one: () => pads.find((p) => p && `${p.id}_${p.index}` === emulator.gamepadSelection[0]),
		press(p: Pad, button = 0) {
			p.buttons[button]!.pressed = true;
			look();
			p.buttons[button]!.pressed = false;
			look();
		},
		/** As EmulatorJS does: off its lists, its player free. */
		unplug(p: Pad) {
			pads[pads.indexOf(p)] = null;
			known.splice(known.indexOf(p), 1);
			const at = emulator.gamepadSelection.indexOf(`${p.id}_${p.index}`);
			if (at >= 0) emulator.gamepadSelection[at] = '';
			look();
		},
		plug(p: Pad) {
			pads.push(p);
			look();
			known.push(p);
			listeners.connected!({});
		},
		choose(...names: Pad[]) {
			names.forEach((p, i) => (emulator.gamepadSelection[i] = `${p.id}_${p.index}`));
			for (const run of menu) run();
		}
	};
}

test('without a main one, the first to press is player 1 and keeps it', () => {
	const [ps4, atari] = [pad(PS4, 0), pad(ATARI, 1)];
	const game = start([ps4, atari]);
	expect(game.one()).toBe(ps4);
	game.press(atari);
	expect(game.one()).toBe(atari);
	game.press(ps4);
	expect(game.one()).toBe(atari);
	game.unplug(atari);
	game.press(ps4);
	expect(game.one()).toBe(ps4);
	expect(game.released).toEqual([]);
});

test('the main one, connected but not pressed, changes nothing', () => {
	const [ps4, xbox, atari] = [pad(PS4, 0), pad(XBOX, 1), pad(ATARI, 2, [-1, -1])];
	const game = start([ps4, xbox, atari], '0e6a:4011');
	expect(game.one()).toBe(ps4);
	game.press(xbox);
	expect(game.one()).toBe(xbox);
	// Its receiver says up and left until the joystick first moves.
	game.look();
	expect(game.one()).toBe(xbox);
	atari.axes = [0, 0];
	game.look();
	expect(game.one()).toBe(xbox);
	atari.axes = [0, -1];
	game.look();
	expect(game.one()).toBe(atari);
});

test('the main one takes it from who pressed before, and nobody from it', () => {
	const [ps4, atari] = [pad(PS4, 0), pad(ATARI, 1)];
	const game = start([ps4, atari], '0e6a:4011');
	game.press(ps4);
	game.press(atari);
	expect(game.players.slice(0, 2)).toEqual([`${ATARI}_1`, `${PS4}_0`]);
	// What the other was holding is let go, once.
	expect(game.released).toHaveLength(24);
	game.press(ps4);
	game.press(atari);
	expect(game.one()).toBe(atari);
	expect(game.released).toHaveLength(24);
});

test('the main one unplugged: as without it, until it is back and presses', () => {
	const [ps4, atari] = [pad(PS4, 0), pad(ATARI, 1)];
	const game = start([ps4, atari], '0e6a:4011');
	game.press(atari);
	game.unplug(atari);
	game.press(ps4);
	expect(game.one()).toBe(ps4);
	game.plug(atari);
	expect(game.one()).toBe(ps4);
	game.press(atari);
	expect(game.one()).toBe(atari);
});

test('back before anyone else presses, it still has to press', () => {
	const [ps4, atari] = [pad(PS4, 0), pad(ATARI, 1)];
	const game = start([ps4, atari], '0e6a:4011');
	game.press(atari);
	game.unplug(atari);
	game.plug(atari);
	expect(game.one()).toBe(ps4);
});

test('the main one seen for the first time with its button down', () => {
	const [ps4, atari] = [pad(PS4, 0), pad(ATARI, 1)];
	const game = start([ps4], '0e6a:4011');
	game.press(ps4);
	atari.buttons[0]!.pressed = true;
	game.plug(atari);
	expect(game.one()).toBe(atari);
});

test('the main one, with more gamepads than players', () => {
	const others = [0, 1, 2, 3].map((i) => pad(PS4, i));
	const atari = pad(ATARI, 4);
	const game = start([...others, atari], '0e6a:4011');
	expect(game.players).not.toContain(`${ATARI}_4`);
	game.press(atari);
	expect(game.one()).toBe(atari);
	expect(new Set(game.players).size).toBe(4);
});

test('another of the same model does not take it', () => {
	const [first, second] = [pad(PS4, 0), pad(PS4, 1)];
	const game = start([first, second], '054c:09cc');
	game.press(second);
	expect(game.one()).toBe(second);
	game.press(first);
	expect(game.one()).toBe(second);
});

test("chosen in the emulator's menu, the main one does not change it", () => {
	const [ps4, atari] = [pad(PS4, 0), pad(ATARI, 1)];
	const game = start([ps4, atari], '0e6a:4011');
	game.choose(ps4, atari);
	game.press(atari);
	expect(game.one()).toBe(ps4);
});

test('the main one is heard though it is not standard and another is', () => {
	const pads = [pad(PS4, 0), pad(ATARI, 1)];
	const heard = (main?: string) =>
		start(pads, main)
			.page.gamepads()
			.map((p: Pad) => p.id);
	expect(heard()).toEqual([PS4]);
	expect(heard('0e6a:4011')).toEqual([PS4, ATARI]);
	expect(heard('054c:09cc')).toEqual([PS4]);
});

test('its model is read as in gamepad.ts', () => {
	const { padKey } = start([]).page;
	for (const id of [PS4, ATARI, '54c-9cc-Wireless Controller', '0-0-Mando', 'Xbox (XInput)'])
		expect(padKey(id)).toBe(gamepadKey(id));
});

/** The page with a game started, its keys, and what it presses in the console: [button, down]. */
function keyboard(core: string, keys?: object) {
	const listeners: [string, (event: unknown) => void][] = [];
	const pressed: [number, number][] = [];
	const emulator = {
		started: true,
		paused: false,
		gameManager: {
			simulateInput: (_: number, button: number, down: number) => pressed.push([button, down])
		}
	};
	new Function(
		'location',
		'navigator',
		'document',
		'window',
		'parent',
		'addEventListener',
		'requestAnimationFrame',
		'setInterval',
		script
	)(
		{ search: keys ? `?${new URLSearchParams({ keys: JSON.stringify(keys) })}` : '' },
		{ getGamepads: () => [] },
		{ getElementById: () => ({ style: {} }) },
		{ EJS_core: core, EJS_emulator: emulator },
		{ dispatchEvent() {} },
		(type: string, run: (event: unknown) => void) => listeners.push([type, run]),
		() => {},
		() => {}
	);
	const send = (type: string, key = '') => {
		const event = { key, code: key, preventDefault() {}, stopImmediatePropagation() {} };
		for (const [name, run] of listeners) if (name === type) run(event);
	};
	return { send, pressed, emulator };
}

test('Supr is the Atari’s Reset (Start), once however long it is held', () => {
	const { send, pressed } = keyboard('atari2600');
	send('keydown', 'Delete');
	send('keydown', 'Delete');
	send('keyup', 'Delete');
	expect(pressed).toEqual([
		[3, 1],
		[3, 0]
	]);
});

test('Supr is let go when the menu takes the focus, and does nothing while paused', () => {
	const { send, pressed, emulator } = keyboard('atari2600');
	send('keydown', 'Delete');
	send('blur');
	expect(pressed).toEqual([
		[3, 1],
		[3, 0]
	]);
	emulator.paused = true;
	send('keydown', 'Delete');
	expect(pressed).toHaveLength(2);
});

test('On an old computer Supr is its own key', () => {
	const { send, pressed } = keyboard('fuse', { a: 'KeyQ' });
	send('keydown', 'Delete');
	expect(pressed).toEqual([]);
});
