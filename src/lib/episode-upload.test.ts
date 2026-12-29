import { describe, expect, test } from 'bun:test';
import { parseEpisode } from './episode-names.ts';
import { episodeFile, planEpisodes, seriesFolder, subtitleOf } from './episode-upload.ts';

const files = (...paths: string[]) => paths.map((path, i) => ({ path, size: 1000 + i }));

describe('planEpisodes', () => {
	test('what the names say', () => {
		expect(planEpisodes(files('Show/Season 2/03 - The End.mkv', 'Show.1x07.Pilot.mp4'))).toEqual([
			{ season: 2, number: 3, title: 'The End' },
			{ season: 1, number: 7, title: 'Pilot' }
		]);
	});
	test('T4E02, as in Spanish', () => {
		expect(
			planEpisodes(
				files('T4E04.mp4', 'Los Simpson T04 E05 - Título.mkv', 'S01E01 - T4E06.mp4', 'Part1E02.mkv')
			)
		).toEqual([
			{ season: 4, number: 4, title: '' },
			{ season: 4, number: 5, title: 'Título' },
			{ season: 1, number: 1, title: 'T4E06' },
			{ season: 1, number: 2, title: 'Part1E02' }
		]);
	});
	test('without a number: after the last of its season, those of the list too', () => {
		const plans = planEpisodes(files('B1_t04.mkv', 'S01E09.mkv', 'B1_t05.mkv'), [
			{ season: 1, number: 6, size: 5 }
		]);
		expect(plans.map((p) => p.number)).toEqual([10, 9, 11]);
		expect(plans[1].title).toBe('');
	});
	test('without a number, sent before: the one it got', () => {
		const plans = planEpisodes(files('B1_t04.mkv', 'B1_t05.mkv'), [
			{ season: 2, number: 6, size: 1000 }
		]);
		expect(plans).toMatchObject([
			{ season: 2, number: 6 },
			{ season: 1, number: 1 }
		]);
	});
	test('the season chosen for all', () => {
		const there = [
			{ season: 1, number: 20, size: 1 },
			{ season: 3, number: 4, size: 2 }
		];
		expect(planEpisodes(files('01.mkv', 'otro.mkv'), there, 3)).toMatchObject([
			{ season: 3, number: 1 },
			{ season: 3, number: 5 }
		]);
	});
});

describe('episodeFile', () => {
	test('the scan reads back the same', () => {
		for (const title of ['El fin', '¿Quién? / "Yo"', 'Superman vs. The Machines', '1984', '']) {
			const file = episodeFile({ season: 2, number: 103, title }, 'x.MKV')!;
			expect(file).toStartWith('Temporada 2/S02E103');
			expect(file).toEndWith('.mkv');
			expect(parseEpisode(file)).toEqual({
				season: 2,
				number: 103,
				title: title || 'Episodio 103'
			});
		}
	});
	test('never another folder, nor too long, nor another kind of file', () => {
		const plan = { season: 1, number: 1, title: '../../etc' };
		expect(episodeFile(plan, 'x.mkv')!.split('/')).toHaveLength(2);
		const long = episodeFile({ ...plan, title: '¿ñ?'.repeat(200) }, 'x.mkv')!;
		expect(Buffer.byteLength(long.split('/')[1])).toBeLessThan(255);
		expect(episodeFile(plan, 'x.exe')).toBeNull();
		expect(episodeFile({ ...plan, season: 100 }, 'x.mkv')).toBeNull();
		expect(episodeFile({ ...plan, number: NaN }, 'x.mkv')).toBeNull();
	});
	test('a subtitle, beside its video', () => {
		const plan = { season: 1, number: 3, title: 'El fin' };
		expect(episodeFile(plan, 'a.srt', 'es-419')).toBe('Temporada 1/S01E03 - El fin.es-419.srt');
		expect(episodeFile(plan, 'a.srt', '../x')).toBe('Temporada 1/S01E03 - El fin.srt');
	});
});

describe('subtitleOf', () => {
	const videos = ['T1/S01E01 - Uno.mkv', 'T1/S01E02 - Dos.mkv'];
	test('by its name', () => {
		expect(subtitleOf('T1/S01E02 - Dos.en.srt', videos)).toEqual({ video: 1, lang: 'en' });
		expect(subtitleOf('T1/S01E01 - Uno.srt', videos)).toEqual({ video: 0, lang: '' });
	});
	test('by its number', () => {
		expect(subtitleOf('subs/Show.1x02.es.srt', videos)).toEqual({ video: 1, lang: 'es' });
		expect(subtitleOf('subs/Show.1x02.srt', videos)).toEqual({ video: 1, lang: '' });
	});
	test('of none', () => {
		expect(subtitleOf('S01E05.srt', videos)).toBeNull();
		expect(subtitleOf('notas.srt', videos)).toBeNull();
	});
});

test('seriesFolder: one folder, never outside', () => {
	expect(seriesFolder(' Tom y Jerry ')).toBe('Tom y Jerry');
	expect(seriesFolder('Uno/Dos')).toBe('Uno Dos');
	expect(seriesFolder('../../x')).not.toContain('/');
	expect(seriesFolder(' .. ')).toBeNull();
});
