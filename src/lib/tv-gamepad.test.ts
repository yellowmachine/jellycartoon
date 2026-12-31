import { expect, test } from 'bun:test';
import { rowsAway } from './tv-gamepad.ts';

test('several rows down or up, in the same column', () => {
	expect(rowsAway(1, 40, 4, 3)).toBe(13);
	expect(rowsAway(13, 40, 4, -3)).toBe(1);
});

test('stops at the first and last rows', () => {
	expect(rowsAway(6, 40, 4, -3)).toBe(2);
	expect(rowsAway(34, 40, 4, 3)).toBe(38);
	expect(rowsAway(2, 40, 4, -3)).toBeNull();
	expect(rowsAway(38, 40, 4, 3)).toBeNull();
});

test('a last row that is not full: its last card', () => {
	expect(rowsAway(3, 10, 4, 3)).toBe(9);
});
