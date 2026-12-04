import { describe, expect, test } from 'bun:test';
import { cleanEpisodeTitle, episodeLabel } from './episode-label.ts';

describe('cleanEpisodeTitle', () => {
	test('keeps a real title', () => {
		expect(cleanEpisodeTitle('Dad Is Disturbed')).toBe('Dad Is Disturbed');
		expect(cleanEpisodeTitle('Episodio 12: La vuelta')).toBe('Episodio 12: La vuelta');
	});
	test("drops MakeMKV's « t00»", () => {
		expect(cleanEpisodeTitle('Game Over t03')).toBe('Game Over');
		expect(cleanEpisodeTitle('title_t00')).toBe('title');
	});
	test("leaves out a disc's code", () => {
		expect(cleanEpisodeTitle('A2 t00')).toBeNull();
		expect(cleanEpisodeTitle('MAGILLA GORILLA DISC 1-B1 t00')).toBeNull();
		expect(cleanEpisodeTitle('12')).toBeNull();
		expect(cleanEpisodeTitle('')).toBeNull();
		expect(cleanEpisodeTitle(null)).toBeNull();
	});
});

describe('episodeLabel', () => {
	test('with and without the season', () => {
		expect(episodeLabel({ season: 1, number: 3, title: 'Big Sister' })).toBe('T1 E3 · Big Sister');
		expect(episodeLabel({ season: 1, number: 3, title: 'A8 t02' }, { season: false })).toBe('E3');
	});
});
