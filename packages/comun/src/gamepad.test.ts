import { afterEach, expect, test } from 'bun:test';
import {
	firstGamepad,
	gamepadKey,
	gamepadName,
	menuGamepads,
	stickDirections
} from 'comun/gamepad.ts';

const before = navigator.getGamepads;
afterEach(() => void (navigator.getGamepads = before));
const having = (
	...pads: ({ id: string; mapping: string; connected?: boolean; buttons?: unknown[] } | null)[]
) => {
	navigator.getGamepads = () =>
		pads.map((p) => p && { connected: true, buttons: [0, 0], ...p }) as unknown as Gamepad[];
	return firstGamepad()?.id;
};

test('one with the standard buttons before a flight stick that comes first', () => {
	const stick = { id: 'T.16000M', mapping: '' };
	expect(having(stick, stick, { id: 'PS4', mapping: 'standard' })).toBe('PS4');
	expect(having(null, stick)).toBe('T.16000M');
	expect(having({ id: 'PS4', mapping: 'standard', connected: false }, stick)).toBe('T.16000M');
	expect(having(null)).toBeUndefined();
});

test('the Atari joystick before a keyboard that says it is a gamepad, and before a flight stick', () => {
	const keyboard = { id: 'Gaming KB (Vendor: 258a Product: 0150)', mapping: '', buttons: [0] };
	const stick = { id: 'T.16000M', mapping: '' };
	const atari = { id: 'Atari CX Wireless Controller (Vendor: 0e6a Product: 4011)', mapping: '' };
	expect(having(keyboard, stick, atari)).toBe(atari.id);
	expect(having(keyboard, stick)).toBe('T.16000M');
	expect(having(keyboard, atari, { id: 'PS4', mapping: 'standard' })).toBe('PS4');
});

test('a stick is no direction until seen at its centre', () => {
	const directions = stickDirections(0.6);
	const at = (...axes: number[]) =>
		directions({ id: 'Atari', index: 1, axes } as unknown as Gamepad);
	expect(at(-1, -1)).toEqual([]);
	expect(at(0, 0)).toEqual([]);
	expect(at(-1, -1)).toEqual(['up', 'left']);
	expect(at(1, 0)).toEqual(['right']);
});

test('its model and its name, as Chromium and Firefox write them', () => {
	for (const [id, key, name] of [
		[
			'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
			'054c:09cc',
			'Wireless Controller'
		],
		['054c-09cc-Wireless Controller', '054c:09cc', 'Wireless Controller'],
		['54c-9cc-Wireless Controller', '054c:09cc', 'Wireless Controller'],
		[
			' Retro Games LTD  Atari CX Wireless Controller (Vendor: 0e6a Product: 4011)',
			'0e6a:4011',
			'Retro Games LTD Atari CX Wireless Controller'
		],
		['0E6A-4011- Retro Games LTD  Atari', '0e6a:4011', 'Retro Games LTD Atari']
	])
		expect([gamepadKey(id!), gamepadName(id!)]).toEqual([key!, name!]);
});

test('without its codes, its whole id', () => {
	const xinput = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';
	expect(gamepadKey(xinput)).toBe(xinput);
	expect(gamepadName(xinput)).toBe('Xbox 360 Controller');
	expect(gamepadKey('0000-0000-Mando')).toBe('0000-0000-Mando');
	expect(gamepadName('')).toBe('Mando sin nombre');
});

test("a game's menu hears the main one too, though it is not standard", () => {
	const ps4 = { id: 'PS4 (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', mapping: 'standard' };
	const atari = { id: 'Atari (Vendor: 0e6a Product: 4011)', mapping: '' };
	having(atari, ps4);
	const heard = (main?: string) => menuGamepads(main).map((p) => p.id);
	expect(heard()).toEqual([ps4.id]);
	expect(heard('0e6a:4011')).toEqual([ps4.id, atari.id]);
	expect(heard('054c:09cc')).toEqual([ps4.id]);
	expect(heard('1111:2222')).toEqual([ps4.id]);
});
