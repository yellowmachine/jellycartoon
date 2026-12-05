import { describe, expect, test } from 'bun:test';
import type { QueueSave } from 'comun/music.ts';
import { handOver, rememberQueue, SOUNDING_MS, soundingQueue, takeHandOver } from './music-now.ts';

const queue = (playing: boolean): QueueSave => ({
	trackIds: [3, 4, 5],
	index: 1,
	positionSec: 42,
	shuffle: false,
	repeat: false,
	single: false,
	radio: null,
	podcast: null,
	changedBy: 'el móvil',
	playing
});

describe('the queue a rule takes home (#700)', () => {
	test('only one sounding a moment ago', () => {
		rememberQueue('u1', 'ana@ejemplo.es', 's1', queue(true));
		expect(soundingQueue('u1')).toMatchObject({ session: 's1', email: 'ana@ejemplo.es' });
		expect(soundingQueue('u1', Date.now() + SOUNDING_MS + 1)).toBeNull();
		rememberQueue('u1', 'ana@ejemplo.es', 's1', queue(false));
		expect(soundingQueue('u1')).toBeNull();
		expect(soundingQueue('nadie')).toBeNull();
	});

	test('handed over: that session told once, another one not', () => {
		rememberQueue('u2', 'luis@ejemplo.es', 's2', queue(true));
		handOver('u2', 's2');
		expect(soundingQueue('u2')).toBeNull();
		expect(takeHandOver('u2', 'otra')).toBe(false);
		expect(takeHandOver('u2', 's2')).toBe(true);
		expect(takeHandOver('u2', 's2')).toBe(false);
	});
});
