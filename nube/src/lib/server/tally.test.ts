import { describe, expect, test } from 'bun:test';
import { tally } from './tally.ts';

describe('tally', () => {
	test('each key its own, until its time is over', () => {
		let now = 0;
		const t = tally(1000, () => now);
		t.add('a');
		now = 999;
		t.add('a');
		expect(t.count('a')).toBe(2);
		expect(t.count('b')).toBe(0);
		now = 1000;
		expect(t.count('a')).toBe(0);
		t.add('a');
		expect(t.count('a')).toBe(1);
	});

	test('past the most kept, the oldest goes', () => {
		const t = tally(1000, () => 0, 2);
		for (const key of ['a', 'b', 'c']) t.add(key);
		expect(['a', 'b', 'c'].map(t.count)).toEqual([0, 1, 1]);
	});
});
