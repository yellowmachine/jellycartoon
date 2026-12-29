import { expect, test } from 'bun:test';
import { gamepadIn, readGamepad } from 'comun/game-gamepads.ts';

const tarantula = { gamepad: '3537:1050', name: 'Tarantula' };
const atari = { gamepad: '0e6a:4011', name: 'Atari CX' };

test("a console's own, else the one for all, else automatic", () => {
	const set = { todos: tarantula, 'consola:atari2600': atari };
	expect(gamepadIn(set, 'atari2600')).toEqual(atari);
	expect(gamepadIn(set, 'snes')).toEqual(tarantula);
	expect(gamepadIn({ 'consola:atari2600': atari }, 'snes')).toBeNull();
	expect(gamepadIn({}, 'atari2600')).toBeNull();
});

test('only a gamepad with its name is kept', () => {
	expect(readGamepad(JSON.stringify({ ...atari, more: 1 }))).toEqual(atari);
	for (const bad of ['', 'null', '{}', '{"gamepad":"","name":"x"}', '{"gamepad":1,"name":"x"}'])
		expect(readGamepad(bad)).toBeNull();
	expect(readGamepad(JSON.stringify({ gamepad: 'x'.repeat(301), name: 'x' }))).toBeNull();
});
