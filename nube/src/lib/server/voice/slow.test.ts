import { describe, expect, test } from 'bun:test';
import { startingTools, tellingSlow } from './slow.ts';
import { WEB_TOOL } from './web-search.ts';

describe('«va a tardar» (#373)', () => {
	test('told once, when the AI starts searching the web, and only to whoever waits', async () => {
		let told = 0;
		const result = await tellingSlow(
			() => told++,
			async () => {
				startingTools(['weather']);
				expect(told).toBe(0);
				await Promise.resolve();
				startingTools(['news', WEB_TOOL]);
				startingTools([WEB_TOOL]);
				return 'hecho';
			}
		);
		expect(result).toBe('hecho');
		expect(told).toBe(1);
		// Outside it, no one to tell: nothing happens.
		startingTools([WEB_TOOL]);
		expect(told).toBe(1);
	});

	test('two orders at once: each told its own', async () => {
		const told: string[] = [];
		await Promise.all([
			tellingSlow(
				() => told.push('a'),
				async () => startingTools([WEB_TOOL])
			),
			tellingSlow(
				() => told.push('b'),
				async () => startingTools(['weather'])
			)
		]);
		expect(told).toEqual(['a']);
	});
});
