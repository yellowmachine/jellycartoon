import { describe, expect, test } from 'bun:test';
import { filmFile, parseMovieName, suggestFilm } from './film-names.ts';

describe('parseMovieName', () => {
	// Real names from the films folder.
	const cases: [string, string, number | null][] = [
		['Casablanca.mkv', 'Casablanca', null],
		['A Fistful of Dollars (1964).mkv', 'A Fistful of Dollars', 1964],
		['El señor de los anillos (1978).mkv', 'El señor de los anillos', 1978],
		['Psycho_t02.mkv', 'Psycho', null],
		['El_Tercer_Hombre_t01.mkv', 'El Tercer Hombre', null],
		['Hotel Transylvania 2 T01.mkv', 'Hotel Transylvania 2', null],
		['Hotel Transylvania 3-Fpl Mainfeature T15.mkv', 'Hotel Transylvania 3', null],
		['Wall•e Disc 1 T02.mkv', 'Wall•e', null],
		['Sleeping Beauty Disc 1_t01.mkv', 'Sleeping Beauty', null],
		['Pinocchio Disc 1.mkv', 'Pinocchio', null],
		['la_niebla.mkv', 'La niebla', null],
		['laura.mkv', 'Laura', null],
		['Monstruos, S.A..mkv', 'Monstruos, S.A.', null],
		['JUAN PABLO II.1.mkv', 'JUAN PABLO II.1', null],
		['2012.mkv', '2012', null],
		['2001 - Una odisea del espacio.mkv', '2001 - Una odisea del espacio', null],
		[
			'Who Framed Roger Rabbit 25th Anniversary Edition T00.mkv',
			'Who Framed Roger Rabbit 25th Anniversary Edition',
			null
		],
		['¡cómo Está El Servicio! (1968).mkv', '¡cómo Está El Servicio!', 1968],
		['Terminator 2 - El juicio final.mkv', 'Terminator 2 - El juicio final', null],
		[
			'El Señor de los Anillos - Las Dos Torres (Ext) Parte 1.mkv',
			'El Señor de los Anillos - Las Dos Torres (Ext) Parte 1',
			null
		],
		[
			"Mickey's Christmas Carol 30th Anniversary Special Edition",
			"Mickey's Christmas Carol 30th Anniversary Special Edition",
			null
		]
	];
	for (const [name, title, year] of cases) {
		test(name, () => expect(parseMovieName(name.replace(/\.mkv$/, ''))).toEqual({ title, year }));
	}
});

describe('suggestFilm', () => {
	const cases: [string, string, number | null][] = [
		['The.Matrix.1999.1080p.BluRay.x264.mkv', 'The Matrix', 1999],
		['Blade.Runner.2049.2017.2160p.UHD.mkv', 'Blade Runner 2049', 2017],
		['Alien (1979) [1080p].mkv', 'Alien', 1979],
		['Alien/title_t00.mkv', 'Alien', null],
		['Alien/Psycho_t02.mkv', 'Psycho', null],
		['Blade Runner 2049.mkv', 'Blade Runner 2049', null],
		['Monstruos, S.A..mkv', 'Monstruos, S.A.', null],
		['2012.mkv', '2012', null]
	];
	for (const [path, title, year] of cases)
		test(path, () => expect(suggestFilm(path)).toEqual({ title, year }));
});

describe('filmFile', () => {
	test('the scan reads back the same', () => {
		for (const [title, year] of [
			['Alien', 1979],
			['¿Qué? 33 y 1/3: "La película"', null],
			['1984', 1984],
			['Monstruos, S.A.', 2001]
		] as const) {
			const file = filmFile(title, year, 'x.MKV')!;
			expect(file).not.toContain('/');
			expect(file).toEndWith('.mkv');
			expect(parseMovieName(file.slice(0, -4))).toEqual({ title, year });
		}
	});
	test('never outside, nor hidden, nor too long', () => {
		expect(filmFile('../../etc', null, 'x.mkv')).not.toMatch(/^\.|\//);
		expect(filmFile(' .. ', null, 'x.mkv')).toBeNull();
		expect(filmFile('Alien', 12, 'x.mkv')).toBeNull();
		expect(Buffer.byteLength(filmFile('¿ñ?'.repeat(200), 1999, 'x.mkv')!)).toBeLessThan(255);
	});
});
