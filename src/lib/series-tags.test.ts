import { expect, test } from 'bun:test';
import { chosenTag, filterTags, tagUrl, withTag } from './series-tags.ts';

const heidi = { title: 'Heidi', tags: ['infantil', 'japoneses'] };
const pitufos = { title: 'Los pitufos', tags: ['infantil'] };
const boys = { title: 'The Boys', tags: ['+18', 'adultos'] };
const plain = { title: 'Ulises', tags: [] };
const all = [heidi, pitufos, boys, plain];

test('the tags, the most used first, without «+18»', () => {
	expect(filterTags(all)).toEqual([
		{ name: 'infantil', count: 2 },
		{ name: 'adultos', count: 1 },
		{ name: 'japoneses', count: 1 }
	]);
});

test('a tag every series has is not offered', () => {
	expect(filterTags([heidi, pitufos])).toEqual([{ name: 'japoneses', count: 1 }]);
});

test('the series with the tag; all without one', () => {
	expect(withTag(all, 'infantil')).toEqual([heidi, pitufos]);
	expect(withTag(all, null)).toEqual(all);
});

test('in the URL and back, also with odd characters', () => {
	const url = new URL('https://casa/tv/series?x=1');
	const chosen = new URL(tagUrl(url, 'ciencia & ficción'), url);
	expect(chosenTag(chosen, [{ name: 'ciencia & ficción' }])).toBe('ciencia & ficción');
	expect(tagUrl(chosen, null)).toBe('/tv/series?x=1');
});

test('a tag that is gone shows them all', () => {
	expect(chosenTag(new URL('https://casa/?etiqueta=vieja'), filterTags(all))).toBeNull();
});
