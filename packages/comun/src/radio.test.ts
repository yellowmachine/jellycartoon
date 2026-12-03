import { describe, expect, test } from 'bun:test';
import { STATIONS, stationBySlug, stationSlug } from './radio.ts';

describe('a station’s own address (#691)', () => {
	test('from its name, readable', () => {
		expect(stationSlug({ name: 'COPE' })).toBe('cope');
		expect(stationSlug({ name: 'Cadena SER' })).toBe('cadena-ser');
		expect(stationSlug({ name: 'Radio Clásica' })).toBe('radio-clasica');
		expect(stationBySlug('cope')?.name).toBe('COPE');
		expect(stationBySlug('nada')).toBeUndefined();
	});

	test('one each, and none taken by Radio’s own pages', () => {
		const slugs = STATIONS.map(stationSlug);
		expect(new Set(slugs).size).toBe(STATIONS.length);
		for (const own of ['titulares', 'podcasts', '']) expect(slugs).not.toContain(own);
	});
});
