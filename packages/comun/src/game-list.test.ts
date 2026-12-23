import { describe, expect, test } from 'bun:test';
import {
	askedFiles,
	coversAnswer,
	gamesFor,
	isCoversAnswer,
	letterOf,
	lettersOf,
	PAGE,
	queryOf,
	withQuery
} from 'comun/game-list.ts';

const games = [
	'1942',
	"'Allo 'Allo",
	'Ñu',
	'Manic Miner',
	'Émigré',
	'Jet Set Willy',
	'¡Goody!'
].map((title) => ({ file: `${title}.tap`, title }));
const titles = (query: Parameters<typeof gamesFor>[1]) =>
	gamesFor(games, query).map((g) => g.title);

describe('letters', () => {
	test('without accents nor what comes before', () => {
		expect(['Émigré', 'Ñu', "'Allo", '¡Goody!'].map(letterOf)).toEqual(['E', 'N', 'A', 'G']);
	});
	test('digits, signs and other alphabets, together', () => {
		expect(['1942', '???', 'Тетрис', ''].map(letterOf)).toEqual(['#', '#', '#', '#']);
	});
	test('only those with games, in order', () => {
		expect(lettersOf(games)).toEqual(['#', 'A', 'E', 'G', 'J', 'M', 'N']);
	});
});

describe('gamesFor', () => {
	test('all of them without a letter nor a search', () => {
		expect(titles({ letter: null, search: '  ' })).toHaveLength(games.length);
	});
	test('a letter', () => {
		expect(titles({ letter: 'M', search: '' })).toEqual(['Manic Miner']);
		expect(titles({ letter: '#', search: '' })).toEqual(['1942']);
	});
	test('any part of the title, in any order, without accents or case', () => {
		expect(titles({ letter: null, search: 'miner MAN' })).toEqual(['Manic Miner']);
		expect(titles({ letter: null, search: 'emigre' })).toEqual(['Émigré']);
	});
	test('a search is of every letter', () => {
		expect(titles({ letter: 'J', search: 'manic' })).toEqual(['Manic Miner']);
	});
});

describe('the address', () => {
	const at = (search: string) => new URL(`http://casa/juegos/spectrum${search}`);
	test('there and back', () => {
		for (const query of [
			{ letter: 'M', search: '' },
			{ letter: '#', search: '' },
			{ letter: null, search: 'jet & willy' },
			{ letter: null, search: '' }
		])
			expect(queryOf(withQuery(at('?letra=B&otro=1'), query).searchParams)).toEqual(query);
	});
	test('keeps the rest, and nothing strange for a letter', () => {
		expect(withQuery(at('?letra=B&otro=1'), { letter: null, search: '' }).search).toBe('?otro=1');
		expect(queryOf(at('?letra=ABC').searchParams).letter).toBeNull();
	});
});

test('askedFiles: only names, and a page at most', () => {
	expect(askedFiles({ files: ['a', 1, null, 'b'] })).toEqual(['a', 'b']);
	expect(askedFiles(null)).toEqual([]);
	expect(askedFiles({ files: Array.from({ length: 500 }, () => 'a') })).toHaveLength(PAGE);
});

test('coversAnswer: the wait, only for boxes missing; told from the boxes alone', () => {
	expect(coversAnswer(['a', 'b'], { a: null }, 60).retryAfter).toBe(60);
	expect(coversAnswer(['a'], { a: null }, 60).retryAfter).toBeNull();
	expect(isCoversAnswer(coversAnswer([], {}, null))).toBe(true);
	expect(isCoversAnswer({ 'a.zip': null, covers: null })).toBe(false);
});
