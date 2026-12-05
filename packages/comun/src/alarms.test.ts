import { describe, expect, test } from 'bun:test';
import { parseAlarmInput } from './alarms.ts';

describe('an alarm that wakes with music (#703)', () => {
	const alarm = {
		kind: 'alarma',
		time: '07:00',
		day: '2026-12-06',
		days: [],
		people: [],
		place: 'casa'
	};

	test('its songs and how they are called, kept', () => {
		const music = { trackIds: [2, 3, 4], title: 'Titles, de Vangelis' };
		expect(parseAlarmInput({ ...alarm, label: '', music })).toMatchObject({ music });
	});

	test('not well formed, an alarm that rings', () => {
		expect(parseAlarmInput({ ...alarm, music: { trackIds: [], title: 'x' } })).not.toHaveProperty(
			'music'
		);
		expect(
			parseAlarmInput({ ...alarm, music: { trackIds: ['a'], title: 'x' } })
		).not.toHaveProperty('music');
	});
});
