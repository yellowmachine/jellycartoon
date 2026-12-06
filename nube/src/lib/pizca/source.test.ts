import { expect, test } from 'bun:test';
import { PROTONDB } from '#lib/pizca-sources.ts';
import {
	sourceDecls,
	sourceHost,
	sourceProblem,
	sourceResults,
	sourceUrl,
	type SourceDef
} from './source.ts';

const def = (over: Partial<SourceDef>): SourceDef => ({ ...PROTONDB, ...over });

test('a source, checked before it is kept (#711): https, its holes and params one to one, fields typed', () => {
	expect(sourceProblem(PROTONDB)).toBeNull();
	expect(sourceHost(PROTONDB.url)).toBe('www.protondb.com');
	expect(sourceProblem(def({ url: 'http://www.protondb.com/{app}' }))).toContain('https');
	expect(sourceProblem(def({ url: 'https://a:b@x.es/{app}' }))).toContain('https');
	expect(sourceProblem(def({ url: 'https://x.es:8080/{app}' }))).toContain('puerto');
	expect(sourceProblem(def({ url: 'https://{app}.x.es/' }))).toContain('nombre del sitio');
	expect(sourceProblem(def({ url: 'https://x.es/{app}/{other}' }))).toContain('hueco');
	expect(sourceProblem(def({ url: 'https://x.es/fixed' }))).toContain('hueco');
	expect(sourceProblem(def({ name: 'events' }))).toContain('ya es otra cosa');
	expect(sourceProblem(def({ name: 'Proton DB' }))).toContain('minúsculas');
	expect(sourceProblem(def({ fields: {} }))).toContain('campos');
	expect(
		sourceProblem(def({ fields: { day: { path: 'a', type: 'date' as never, about: '' } } }))
	).toContain('text, number, bool');
});

test('its address: each hole only of its kind, encoded', () => {
	expect(sourceUrl(PROTONDB, { app: '1145360' })).toBe(
		'https://www.protondb.com/api/v1/reports/summaries/1145360.json'
	);
	expect(sourceUrl(PROTONDB, { app: '../admin' })).toEqual({ problem: '«app» no vale: digits' });
	expect(sourceUrl(PROTONDB, { app: null })).toEqual({ problem: '«app» no vale: digits' });
	const search = def({
		url: 'https://x.es/buscar?q={q}',
		params: { q: { about: 'what', kind: 'text' } }
	});
	expect(sourceUrl(search, { q: 'a b&c=d' })).toBe('https://x.es/buscar?q=a%20b%26c%3Dd');
	const word = def({ url: 'https://x.es/{w}', params: { w: { about: '', kind: 'word' } } });
	expect(sourceUrl(word, { w: 'Hades_2' })).toBe('https://x.es/Hades_2');
	expect(sourceUrl(word, { w: 'a/b' })).toEqual({ problem: '«w» no vale: word' });
});

test('its answer: the fields read, each of its type; what is not, nil; a list, by its path', () => {
	expect(sourceResults(PROTONDB, { tier: 'Gold', total: 120, score: 0.7 })).toEqual([
		{ tier: 'gold', reports: 120 }
	]);
	expect(sourceResults(PROTONDB, { tier: 'pending', total: '3' })).toEqual([
		{ tier: null, reports: 3 }
	]);
	expect(sourceResults(PROTONDB, '<html>')).toEqual([]);
	const list = def({
		list: 'data.items',
		fields: {
			name: { path: 'name', type: 'text', about: '' },
			free: { path: 'price.free', type: 'bool', about: '' }
		}
	});
	expect(
		sourceResults(list, {
			data: { items: [{ name: 'A', price: { free: true } }, { name: 2 }, { other: 1 }] }
		})
	).toEqual([
		{ name: 'A', free: true },
		{ name: '2', free: null }
	]);
});

test('an answer keyed by what was asked (Steam’s): the hole in the path, filled', () => {
	const steam = def({
		url: 'https://store.steampowered.com/api/appdetails?appids={app}&cc=es',
		fields: { cents: { path: '{app}.data.price_overview.final', type: 'number', about: '' } }
	});
	expect(sourceProblem(steam)).toBeNull();
	expect(
		sourceResults(steam, { '620': { data: { price_overview: { final: 999 } } } }, { app: '620' })
	).toEqual([{ cents: 999 }]);
	expect(sourceResults(steam, { '620': {} }, { app: 620 })).toEqual([]);
	expect(
		sourceProblem(def({ fields: { cents: { path: '{other}.final', type: 'number', about: '' } } }))
	).toContain('hueco');
});

test('a closed list as the site writes it: «Very Positive» is `very_positive`', () => {
	const reviews = def({
		fields: {
			summary: { path: 'q.desc', type: { oneOf: ['very_positive', 'mixed'] }, about: '' }
		}
	});
	expect(sourceResults(reviews, { q: { desc: 'Very Positive' } })).toEqual([
		{ summary: 'very_positive' }
	]);
	expect(sourceResults(reviews, { q: { desc: 'Mostly Negative' } })).toEqual([]);
});

test('in the manifest: from outside, its fields to the AI only as data, its params as text', () => {
	const { record, collection } = sourceDecls(PROTONDB);
	expect(record.outside).toBe(true);
	expect(record.about).toContain('www.protondb.com');
	expect(record.fields.tier).toMatchObject({
		type: { k: 'symbol', oneOf: ['platinum', 'gold', 'silver', 'bronze', 'borked'] },
		nullable: true
	});
	expect(collection).toMatchObject({ of: 'proton', args: { app: { type: { k: 'text' } } } });
});
