import { describe, expect, test } from 'bun:test';
import type { SlowWhy } from 'comun/voice.ts';
import { slowWhy, startingTools, tellingSlow } from './slow.ts';
import { WEB_TOOL } from './web-search.ts';

const call = (name: string, args: Record<string, unknown> = {}) => ({ name, args });

describe('«va a tardar» (#373)', () => {
	test('told once, when the AI starts searching the web, and only to whoever waits', async () => {
		const told: (SlowWhy | undefined)[] = [];
		const result = await tellingSlow(
			(why) => told.push(why),
			async () => {
				startingTools([call('weather')]);
				expect(told).toEqual([]);
				await Promise.resolve();
				startingTools([call('news'), call(WEB_TOOL, { query: 'x' })]);
				startingTools([call(WEB_TOOL)]);
				return 'hecho';
			}
		);
		expect(result).toBe('hecho');
		expect(told).toEqual(['search']);
		// Outside it, no one to tell: nothing happens.
		startingTools([call(WEB_TOOL)]);
		expect(told).toEqual(['search']);
	});

	test('two orders at once: each told its own', async () => {
		const told: string[] = [];
		await Promise.all([
			tellingSlow(
				() => told.push('a'),
				async () => startingTools([call(WEB_TOOL)])
			),
			tellingSlow(
				() => told.push('b'),
				async () => startingTools([call('weather')])
			)
		]);
		expect(told).toEqual(['a']);
	});

	test('«do_now» is a search only when it says it reads a source (2026-12-18)', () => {
		expect(slowWhy(call('do_now', { text: 'la luz', looks_up: true }))).toBe('search');
		expect(slowWhy(call('do_now', { text: 'aviso a las citas', looks_up: false }))).toBeNull();
		expect(slowWhy(call('do_now', { text: 'aviso a las citas' }))).toBeNull();
		expect(slowWhy(call(WEB_TOOL, { query: 'x' }))).toBe('search');
		expect(slowWhy(call('weather'))).toBeNull();
	});
});
