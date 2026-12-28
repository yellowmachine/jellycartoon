import { afterEach, expect, test } from 'bun:test';
import { firstGamepad, stickDirections } from 'comun/gamepad.ts';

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
