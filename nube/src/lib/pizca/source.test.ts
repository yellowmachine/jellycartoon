import { expect, test } from 'bun:test';
import {
	LUZ,
	PROTONDB,
	SUGGESTED_SOURCES,
	WIKIPEDIA_SEARCH,
	WIKIPEDIA_SUMMARY
} from '#lib/pizca-sources.ts';
import {
	SOURCE_MAX,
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

test('the suggested sources are all valid ones, with different names', () => {
	for (const { def } of SUGGESTED_SOURCES) expect(sourceProblem(def)).toBeNull();
	const names = SUGGESTED_SOURCES.map((x) => x.def.name);
	expect(new Set(names).size).toBe(names.length);
});

test('its own most (the 24 hours of a day), checked; none, ten', () => {
	expect(sourceProblem(def({ max: 24 }))).toBeNull();
	for (const max of [0, 25, 2.5]) expect(sourceProblem(def({ max }))).toContain('de 1 a 24');
	const list = { data: Array.from({ length: 30 }, (_, i) => ({ total: i })) };
	expect(sourceResults(def({ list: 'data' }), list)).toHaveLength(SOURCE_MAX);
	expect(sourceResults(def({ list: 'data', max: 24 }), list)).toHaveLength(24);
	expect(sourceDecls(def({ max: 24 })).collection.max).toBe(24);
});

test('Wikipedia’s search (2026-12-18): without its marks, where the words were found', () => {
	expect(sourceUrl(WIKIPEDIA_SEARCH, { q: 'actriz Paprika' })).toBe(
		'https://es.wikipedia.org/w/rest.php/v1/search/page?q=actriz%20Paprika&limit=5'
	);
	const answer = {
		pages: [
			{
				id: 8386667,
				key: 'Debora_Caprioglio',
				title: 'Debora Caprioglio',
				excerpt:
					'principalmente por su papel protagónico en la película de 1991 <span class="searchmatch">Paprika</span>\u200b del director &quot;<span class="searchmatch">Tinto</span>&quot;',
				description: 'actriz italiana',
				thumbnail: null
			}
		]
	};
	expect(sourceResults(WIKIPEDIA_SEARCH, answer)).toEqual([
		{
			title: 'Debora Caprioglio',
			description: 'actriz italiana',
			excerpt:
				'principalmente por su papel protagónico en la película de 1991 Paprika\u200b del director "Tinto"'
		}
	]);
});

test('an article’s summary, by its title with spaces and accents', () => {
	expect(sourceUrl(WIKIPEDIA_SUMMARY, { titulo: 'Paprika (película de 1991)' })).toBe(
		'https://es.wikipedia.org/api/rest_v1/page/summary/Paprika%20(pel%C3%ADcula%20de%201991)'
	);
	expect(
		sourceResults(WIKIPEDIA_SUMMARY, {
			type: 'standard',
			title: 'Paprika (película de 1991)',
			description: 'película de 1991 dirigida por Tinto Brass',
			extract: 'Paprika es una película italiana filmada en 1991, dirigida por Tinto Brass.'
		})
	).toEqual([
		{
			title: 'Paprika (película de 1991)',
			description: 'película de 1991 dirigida por Tinto Brass',
			extract: 'Paprika es una película italiana filmada en 1991, dirigida por Tinto Brass.'
		}
	]);
});

test('the electricity price (Red Eléctrica, 2026-12-18): the whole day, the day only as a date', () => {
	expect(sourceUrl(LUZ, { dia: '2026-12-18' })).toBe(
		'https://apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real?start_date=2026-12-18T00:00&end_date=2026-12-18T23:59&time_trunc=hour'
	);
	expect(sourceUrl(LUZ, { dia: '2026-12-18&x=1' })).toEqual({ problem: '«dia» no vale: word' });
	const values = Array.from({ length: 24 }, (_, h) => ({
		value: 100 + h,
		percentage: 0.5,
		datetime: `2026-12-18T${String(h).padStart(2, '0')}:00:00.000+01:00`
	}));
	const got = sourceResults(LUZ, {
		data: { type: 'Precios mercado peninsular en tiempo real' },
		included: [{ type: 'PVPC', attributes: { title: 'PVPC', values } }]
	});
	expect(got).toHaveLength(24);
	expect(got[23]).toEqual({ hora: '2026-12-18T23:00:00.000+01:00', precio: 123 });
});

test('the orders their descriptions show are ones Pizca takes', async () => {
	const { readCheckedOrder } = await import('./now.ts');
	const { SEILIDE_MANIFEST, withSources } = await import('#lib/pizca-seilide.ts');
	const check = readCheckedOrder(
		withSources(SEILIDE_MANIFEST, [WIKIPEDIA_SEARCH, WIKIPEDIA_SUMMARY, LUZ])
	);
	for (const steps of [
		'wikipedia(q: "actriz Paprika Tinto Brass").map { |a| "#{a.title}: #{a.excerpt}" }.join(" · ")',
		'wikipedia_resumen(titulo: wikipedia(q: "Blade Runner").first.title).first&.extract',
		'h = luz(dia: "2026-12-18").min_by { |h| h.precio }\n  "A las #{h.hora}, #{(h.precio / 10).round(1)} céntimos el kWh."'
	])
		expect(() => check(`now understood: "Lo miro." do\n  ${steps}\nend`)).not.toThrow();
});
