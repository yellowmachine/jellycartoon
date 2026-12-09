import { expect, test } from 'bun:test';
import { byUse, scoreNow } from './place-use.ts';

/** El tiempo's places, the most looked at first: each look worn down to half in a month. */
const now = new Date('2026-12-09T12:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

test('una vez de hace un mes vale la mitad; nunca, nada', () => {
	expect(scoreNow(1, now, now)).toBe(1);
	expect(scoreNow(4, daysAgo(30), now)).toBeCloseTo(2);
	expect(scoreNow(4, daysAgo(60), now)).toBeCloseTo(1);
	expect(scoreNow(0, null, now)).toBe(0);
});

test('lo más mirado primero; lo de un verano pasa detrás de lo de ahora; los demás, por nombre', () => {
	const order = byUse(
		[
			{ name: 'Zahara', score: 0, at: null },
			{ name: 'Playa', score: 20, at: daysAgo(180) },
			{ name: 'Pueblo', score: 3, at: daysAgo(2) },
			{ name: 'Abuela', score: 0, at: null },
			{ name: 'Trabajo', score: 1, at: daysAgo(1) }
		],
		now
	).map((p) => p.name);
	expect(order).toEqual(['Pueblo', 'Trabajo', 'Playa', 'Abuela', 'Zahara']);
});
