import { expect, test } from 'bun:test';
import { nextPending, pendingCount, withoutTaken, type QueuedReceipt } from './receipt-queue.ts';

const queue = (...states: QueuedReceipt<unknown>['state'][]) =>
	states.map((state) => ({ draft: {}, state }));

test('the next one to check: the following, else one left behind', () => {
	expect(nextPending(queue('guardado', 'pendiente', 'pendiente'), 0)).toBe(1);
	expect(nextPending(queue('pendiente', 'saltado', 'guardado'), 2)).toBe(0);
	expect(nextPending(queue('guardado', 'saltado'), 1)).toBe(-1);
	expect(pendingCount(queue('guardado', 'pendiente', 'saltado'))).toBe(1);
});

test('what one took is not proposed to the others', () => {
	const part = (id: number) => ({ id, date: '2026-12-01', total: 100, text: 'a', store: 'b' });
	const q = [
		{ draft: { fixed: { id: 7 }, merge: [part(1)], gathers: true }, state: 'guardado' as const },
		{ draft: { fixed: { id: 7 }, merge: [part(1)], gathers: true }, state: 'pendiente' as const },
		{ draft: { fixed: { id: 8 }, merge: [part(2)], gathers: true }, state: 'pendiente' as const }
	];
	withoutTaken(q, 0, { fixed: 7, gathered: [1] });
	expect(q.map((e) => e.draft)).toEqual([
		{ fixed: { id: 7 }, merge: [part(1)], gathers: true },
		{ fixed: null, merge: null, gathers: false },
		{ fixed: { id: 8 }, merge: [part(2)], gathers: true }
	] as never);
});
