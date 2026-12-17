import { describe, expect, test } from 'bun:test';
import { DEFAULT_KEYS, isGameKeys, keyLabel, keysOr } from './game-keys.ts';
import { SYSTEMS } from './game-systems.ts';

describe('game keys', () => {
	test('the usual ones are QAOP and space, and valid on both computers', () => {
		expect(keysOr(null)).toEqual({
			up: 'KeyQ',
			down: 'KeyA',
			left: 'KeyO',
			right: 'KeyP',
			a: 'Space'
		});
		expect(isGameKeys('amstrad', DEFAULT_KEYS)).toBe(true);
		expect(isGameKeys('spectrum', DEFAULT_KEYS)).toBe(true);
	});

	test('a game’s own keys win over the usual ones', () => {
		expect(keysOr({ a: 'KeyM' })).toEqual({ a: 'KeyM' });
	});

	test('only the gamepad’s buttons, each with one of that computer’s keys', () => {
		expect(isGameKeys('amstrad', { up: 'ArrowUp', start: 'Digit1' })).toBe(true);
		expect(isGameKeys('amstrad', {})).toBe(true);
		// The Spectrum has no cursor keys of its own.
		expect(isGameKeys('spectrum', { up: 'ArrowUp' })).toBe(false);
		expect(isGameKeys('amstrad', { home: 'KeyQ' })).toBe(false);
		expect(isGameKeys('amstrad', { up: 'F1' })).toBe(false);
		expect(isGameKeys('amstrad', { up: 7 })).toBe(false);
		for (const bad of [null, undefined, 'QAOP', ['KeyQ']])
			expect(isGameKeys('amstrad', bad)).toBe(false);
	});

	test('keys say what the computer’s keyboard says', () => {
		expect(keyLabel('amstrad', 'Space')).toBe('Espacio');
		expect(keyLabel('spectrum', 'ShiftLeft')).toBe('Caps Shift');
		expect(keyLabel('amstrad', 'KeyQ')).toBe('Q');
	});

	test('only the computers are played with keys', () => {
		const computers = Object.entries(SYSTEMS)
			.filter(([, s]) => s.keyboard)
			.map(([id]) => id);
		expect(computers).toEqual(['amstrad', 'spectrum']);
	});
});
