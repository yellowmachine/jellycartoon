import { describe, expect, test } from 'bun:test';
import type { PlannedEffect } from '#lib/pizca/run.ts';
import { withoutUntimed } from './order-untimed.ts';

const event = (id: string, title: string, time: string | null) => ({
	record: 'event',
	id,
	fields: { title, day: '2026-12-21', time, repeats: false }
});
const remind = (value: string, targets: PlannedEffect['targets']): PlannedEffect => ({
	effect: 'remind',
	targets,
	args: { value },
	supervised: false
});

describe('withoutUntimed: an hour before needs a time (2026-12-08)', () => {
	test('both without time: nothing to do, said with what may be done instead', () => {
		const { effects, skipped } = withoutUntimed([
			remind('hour_before', [event('1', 'Revisión del Kia', null), event('2', 'Solomillo', null)])
		]);
		expect(effects).toEqual([]);
		expect(skipped).toHaveLength(1);
		expect(skipped[0]).toContain('no tienen hora');
		expect(skipped[0]).toContain('el día antes');
		expect(skipped[0]).toContain('«Revisión del Kia');
	});

	test('one with time kept, the other said', () => {
		const { effects, skipped } = withoutUntimed([
			remind('hour_before', [
				event('1', 'Revisión del Kia', '09:30'),
				event('2', 'Solomillo', null)
			])
		]);
		expect(effects).toHaveLength(1);
		expect(effects[0]!.targets.map((t) => t.id)).toEqual(['1']);
		expect(skipped[0]).toContain('«Solomillo');
		expect(skipped[0]).toContain('no tiene hora');
	});

	test('the day before, without time, and a notice: untouched', () => {
		const notify: PlannedEffect = {
			effect: 'notify',
			targets: [],
			args: { text: 'x' },
			supervised: false
		};
		const list = [remind('day_before', [event('2', 'Solomillo', null)]), notify];
		const { effects, skipped } = withoutUntimed(list);
		expect(effects).toEqual(list);
		expect(skipped).toEqual([]);
	});
});
