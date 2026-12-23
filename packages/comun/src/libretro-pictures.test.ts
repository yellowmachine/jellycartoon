import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import {
	bestName,
	GitHubWait,
	libretroPng,
	namesOf,
	pictureName,
	secondsToWait,
	titleKey,
	waitOf
} from 'comun/libretro-pictures.ts';

const names = namesOf([
	'007 - A View to a Kill (1985)(Domark)',
	'Sonic _ Knuckles (World)',
	'Sonic The Hedgehog 3 (Japan, Korea) (En)',
	'Sonic The Hedgehog 3 (USA)',
	'Price of Magik, The (Level 9 Computing Ltd)',
	'Ping (1984)(Una)',
	'Ping (1984)(Otra)',
	'Mario Adventure [h][Super Mario Bros. 3]'
]);

describe('bestName', () => {
	test('its own name, with libretro’s characters', () => {
		expect(bestName(names, 'Sonic & Knuckles (World)')).toBe('Sonic _ Knuckles (World)');
	});
	test('another version of the same title', () => {
		expect(bestName(names, '007 - A View to a Kill (1985)(Domark)[a]')).toBe(
			'007 - A View to a Kill (1985)(Domark)'
		);
		expect(bestName(names, 'Sonic The Hedgehog 3 (Europe)')).toBe('Sonic The Hedgehog 3 (USA)');
	});
	test('of several, the one that shares more', () => {
		expect(bestName(names, 'Ping (1984)(Otra)[a]')).toBe('Ping (1984)(Otra)');
	});
	test('the article before or after', () => {
		expect(bestName(names, 'The Price of Magik (1986)(Level 9)')).toBe(
			'Price of Magik, The (Level 9 Computing Ltd)'
		);
	});
	test('not a game that only looks like it, nor one hacked into another', () => {
		expect(bestName(names, 'Sonic The Hedgehog 2 (World)')).toBeNull();
		expect(bestName(names, 'Super Mario Bros. 3 (USA)')).toBeNull();
	});
});

test('titleKey: a name that is all marks is not empty', () => {
	expect(titleKey('(Core) Demo (2007)')).not.toBe('');
});

describe('libretroPng', () => {
	const png = new Uint8Array([0x89, 0x50, 1, 2]);
	let asked: string[] = [];
	const answer = (files: Record<string, BodyInit>) => {
		asked = [];
		return spyOn(globalThis, 'fetch').mockImplementation((async (url: string) => {
			const name = decodeURIComponent(url.split('/').pop()!);
			asked.push(name);
			return files[name] ? new Response(files[name]) : new Response('404', { status: 404 });
		}) as unknown as typeof fetch);
	};
	let spy: ReturnType<typeof answer>;
	afterEach(() => spy.mockRestore());

	test('the picture', async () => {
		spy = answer({ 'A.png': png });
		expect(await libretroPng('nes', 'caratula', 'A')).toEqual(png);
	});
	test('a link to another, once', async () => {
		spy = answer({ 'A.png': 'B (USA).png', 'B (USA).png': png });
		expect(await libretroPng('nes', 'caratula', 'A')).toEqual(png);
		expect(asked).toEqual(['A.png', 'B (USA).png']);
	});
	test('neither a loop, nor another place, nor something else', async () => {
		spy = answer({ 'A.png': 'A.png', 'C.png': '../../otro/x.png', 'D.png': '<html>' });
		for (const name of ['A', 'C', 'D', 'E'])
			expect(libretroPng('nes', 'caratula', name)).rejects.toThrow();
	});
});

describe('GitHub asks to wait', () => {
	const now = Date.UTC(2026, 11, 23, 9);
	const wait = (status: number, headers: Record<string, string> = {}) => {
		const until = waitOf(new Response('', { status, headers }), now);
		return until && (until - now) / 1000;
	};
	test('as long as it says, in seconds, as a date or when the hour’s are back', () => {
		expect(wait(429, { 'retry-after': '90' })).toBe(90);
		expect(wait(429, { 'retry-after': new Date(now + 60_000).toUTCString() })).toBe(60);
		const reset = String(now / 1000 + 720);
		expect(wait(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset })).toBe(720);
	});
	test('some minutes if it does not say, and never for days', () => {
		expect(wait(429)).toBe(300);
		expect(wait(429, { 'retry-after': '999999' })).toBe(7200);
	});
	test('not for any other answer', () => {
		expect([wait(200), wait(404), wait(403), wait(500)]).toEqual([null, null, null, null]);
	});
	test('meanwhile nothing is asked, and it is told once; the other server goes on', async () => {
		let asked = 0;
		const spy = spyOn(globalThis, 'fetch').mockImplementation((async () => {
			asked++;
			return new Response('', { status: 429, headers: { 'retry-after': '1' } });
		}) as unknown as typeof fetch);
		try {
			const problems = await Promise.all(
				['A', 'B'].map((n) => libretroPng('nes', 'caratula', n).catch((p) => p))
			);
			expect(problems.map((p) => p instanceof GitHubWait && p.told)).toEqual([true, false]);
			expect(asked).toBe(2);
			expect(secondsToWait()).toBe(1);
			expect(libretroPng('nes', 'caratula', 'C')).rejects.toBeInstanceOf(GitHubWait);
			expect(asked).toBe(2);
			await pictureName('gb', 'A', 'caratula').catch(() => {});
			expect(asked).toBe(3);
			await Bun.sleep(1100);
			expect(secondsToWait()).toBeNull();
			await libretroPng('nes', 'caratula', 'C').catch(() => {});
			expect(asked).toBe(4);
		} finally {
			spy.mockRestore();
			// The last answer's wait, over.
			await Bun.sleep(1100);
		}
	});
});
