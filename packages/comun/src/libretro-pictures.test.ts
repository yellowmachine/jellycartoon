import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { bestName, libretroPng, namesOf, titleKey } from 'comun/libretro-pictures.ts';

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
