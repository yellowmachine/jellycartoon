import { describe, expect, test } from 'bun:test';
import {
	defaultLoad,
	inValley,
	learnLoad,
	movable,
	proposal,
	toValley,
	type HourUse
} from './plug-load.ts';

/** Local hour in Madrid in November (UTC+1). */
const at = (day: string, hour: number) =>
	new Date(Date.parse(`${day}T00:00:00Z`) + (hour - 1) * 3_600_000);
const days = (from: string, n: number) =>
	Array.from({ length: n }, (_, i) =>
		new Date(Date.parse(`${from}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10)
	);
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

/** A water heater of 2 kW on from 19 to 21 every day: 4 kWh, in punta on weekdays. */
const TERMO: HourUse[] = days('2026-11-02', 28).flatMap((d) => [
	{ at: at(d, 19), wh: 2000 },
	{ at: at(d, 20), wh: 2000 }
]);

/** A washing machine on Mondays and Thursdays at 19, two hours of 0,6 kWh. */
const LAVADORA: HourUse[] = days('2026-11-02', 28)
	.filter((d) => [1, 4].includes(weekday(d)))
	.flatMap((d) => [
		{ at: at(d, 19), wh: 600 },
		{ at: at(d, 20), wh: 600 },
		{ at: at(d, 22), wh: 5 }
	]);

describe('what a plug uses, learned', () => {
	test('a water heater: by month and period, its power, and a schedule ending at 8', () => {
		const l = learnLoad(TERMO)!;
		expect(l.days).toBe(28);
		const nov = l.byMonth[10]!;
		// 20 weekdays in punta, 8 weekend days in valle.
		expect(nov.P1).toBeCloseTo((20 * 4) / 28);
		expect(nov.P3).toBeCloseTo((8 * 4) / 28);
		expect(l.byMonth[0]).toBeNull();
		expect(l.maxKw).toBe(2);
		expect(movable(l, 'repartible')).toBe(1);
		// 4 kWh at 2 kW, with a margin: 3 hours, from 5 to 8.
		expect(proposal(l, 'repartible')).toEqual({
			kind: 'horario',
			days: [0, 1, 2, 3, 4, 5, 6],
			start: '05:00',
			end: '08:00',
			hours: 3
		});
		expect(inValley(l)).toBeCloseTo(8 / 28);
	});

	test('to valle in a bill: its days at its month’s use; fixed, nothing', () => {
		const l = learnLoad(TERMO)!;
		const moved = toValley(l, 'repartible', { periodStart: '2026-11-01', periodEnd: '2026-11-30' });
		expect(moved.P1).toBeCloseTo((30 * 20 * 4) / 28);
		expect(moved.P2).toBe(0);
		expect(toValley(l, 'fijo', { periodStart: '2026-11-01', periodEnd: '2026-11-30' })).toEqual({
			P1: 0,
			P2: 0
		});
	});

	test('a washing machine: its cycles, a week, and its delayed start instead of a schedule', () => {
		const l = learnLoad(LAVADORA, at('2026-11-29', 23))!;
		expect(l.cycles).toEqual({ perWeek: 2, kwh: 1.2, hours: 2, usualStart: 19 });
		expect(movable(l, 'ciclo')).toBe(1);
		expect(proposal(l, 'ciclo')).toEqual({ kind: 'ciclo', hours: 2 });
		expect(proposal(l, 'fijo')).toBeNull();
	});

	test('nothing, nothing learned; the kind says the load', () => {
		expect(learnLoad([])).toBeNull();
		expect(defaultLoad('lavadora')).toBe('ciclo');
		expect(defaultLoad('termo')).toBe('repartible');
		expect(defaultLoad('nevera')).toBe('fijo');
	});
});
