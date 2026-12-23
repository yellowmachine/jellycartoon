import { afterEach, expect, test } from 'bun:test';
import { firstGamepad } from 'comun/gamepad.ts';

const before = navigator.getGamepads;
afterEach(() => void (navigator.getGamepads = before));
const having = (...pads: ({ id: string; mapping: string; connected?: boolean } | null)[]) => {
	navigator.getGamepads = () => pads.map((p) => p && { connected: true, ...p }) as Gamepad[];
	return firstGamepad()?.id;
};

test('one with the standard buttons before a flight stick that comes first', () => {
	const stick = { id: 'T.16000M', mapping: '' };
	expect(having(stick, stick, { id: 'PS4', mapping: 'standard' })).toBe('PS4');
	expect(having(null, stick)).toBe('T.16000M');
	expect(having({ id: 'PS4', mapping: 'standard', connected: false }, stick)).toBe('T.16000M');
	expect(having(null)).toBeUndefined();
});
