import type { SourceDef } from '#lib/pizca/source.ts';

/**
 * Sources of Pizca's already written (#711), offered in «Reglas → Fuentes» to add with one tap:
 * data like any other source, and gone like any other.
 */

/** ProtonDB: how a Steam game runs on Linux and the Steam Deck, from its public summary. */
export const PROTONDB: SourceDef = {
	name: 'proton',
	about:
		'ProtonDB’s rating of a Steam game (how it runs on Linux and the Steam Deck), by its Steam app id (a wish’s `steam_app`); e.g. `proton(app: w.steam_app).any? { |p| p.tier == :platinum }`',
	label: 'ProtonDB',
	does: 'Cómo va cada juego de Steam en Linux y en la Steam Deck, según quienes lo juegan.',
	url: 'https://www.protondb.com/api/v1/reports/summaries/{app}.json',
	params: {
		app: { about: 'the Steam app id', label: 'número del juego en Steam', kind: 'digits' }
	},
	fields: {
		tier: {
			path: 'tier',
			type: { oneOf: ['platinum', 'gold', 'silver', 'bronze', 'borked'] },
			about:
				'its rating: :platinum (perfect), :gold (fine after tweaks), :silver, :bronze, :borked (does not run); nil if not rated yet'
		},
		reports: { path: 'total', type: 'number', about: 'how many players reported it' }
	}
};

/**
 * Wikipedia in Spanish, searched (2026-12-18): who was in a film, who someone was, what something
 * is. Its search also says where the words were found, which often holds the answer the article's
 * summary does not («la actriz de Paprika» is in Debora Caprioglio's, not in the film's).
 */
export const WIKIPEDIA_SEARCH: SourceDef = {
	name: 'wikipedia',
	about:
		'Spanish Wikipedia searched by words (who was in a film, who someone is): up to 5 articles, each with title, description and the bit where the words were found, often the answer. E.g. `wikipedia(q: "actriz Paprika Tinto Brass").map { |a| "#{a.title}: #{a.excerpt}" }.join(" · ")`',
	label: 'Wikipedia',
	does: 'Busca en la Wikipedia en español: quién salía en una película, quién es alguien, qué es algo.',
	url: 'https://es.wikipedia.org/w/rest.php/v1/search/page?q={q}&limit=5',
	params: { q: { about: 'the words to search for', label: 'qué buscar', kind: 'text' } },
	list: 'pages',
	fields: {
		title: { path: 'title', type: 'text', about: 'the article’s title' },
		description: { path: 'description', type: 'text', about: 'what it is, in a few words' },
		excerpt: {
			path: 'excerpt',
			type: 'text',
			about: 'the bit of the article where the words were found'
		}
	}
};

/** The start of one Wikipedia article, by its title (as `wikipedia` gives it). */
export const WIKIPEDIA_SUMMARY: SourceDef = {
	name: 'wikipedia_resumen',
	about:
		'The first paragraph of a Spanish Wikipedia article, by its exact title (as `wikipedia` gives it): e.g. `wikipedia_resumen(titulo: wikipedia(q: "Blade Runner").first.title).first&.extract`',
	label: 'Resumen de Wikipedia',
	does: 'El primer párrafo de un artículo de la Wikipedia, para contar qué es algo o quién es alguien.',
	url: 'https://es.wikipedia.org/api/rest_v1/page/summary/{titulo}',
	params: {
		titulo: { about: 'the article’s exact title', label: 'título del artículo', kind: 'text' }
	},
	fields: {
		title: { path: 'title', type: 'text', about: 'the article’s title' },
		description: { path: 'description', type: 'text', about: 'what it is, in a few words' },
		extract: { path: 'extract', type: 'text', about: 'its first paragraph' }
	}
};

/**
 * The regulated electricity price (PVPC) of each hour of a day, from Red Eléctrica's public data
 * (2026-12-18): when to put the washing machine on. Tomorrow's is out at about 20:15; before, none.
 */
export const LUZ: SourceDef = {
	name: 'luz',
	about:
		'Spain’s regulated electricity price (PVPC) for each hour of a day "YYYY-MM-DD": today, or tomorrow after about 20:15. In €/MWh (÷10, cents per kWh). Cheapest hour: `luz(dia: "2026-12-18").min_by { |h| h.precio }`',
	label: 'Precio de la luz',
	does: 'El precio de la luz (PVPC) de cada hora, de Red Eléctrica: a qué hora poner la lavadora.',
	url: 'https://apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real?start_date={dia}T00:00&end_date={dia}T23:59&time_trunc=hour',
	params: {
		dia: { about: 'the day, as text "YYYY-MM-DD"', label: 'día (AAAA-MM-DD)', kind: 'word' }
	},
	list: 'included.0.attributes.values',
	max: 24,
	fields: {
		hora: {
			path: 'datetime',
			type: 'text',
			about: 'when the hour starts, as "2026-12-18T10:00:00.000+01:00"'
		},
		precio: { path: 'value', type: 'number', about: 'its price, in €/MWh' }
	}
};

export const SUGGESTED_SOURCES: { def: SourceDef; label: string; why: string }[] = [
	{
		def: PROTONDB,
		label: 'ProtonDB',
		why: 'Cómo va cada juego de Steam en Linux y en la Steam Deck: para tus Deseos.'
	},
	{
		def: WIKIPEDIA_SEARCH,
		label: 'Wikipedia',
		why: 'Para «¿quién salía en…?», «¿quién era…?»: la voz lo mira aquí antes que en internet.'
	},
	{
		def: WIKIPEDIA_SUMMARY,
		label: 'Resumen de Wikipedia',
		why: 'Junto con la de Wikipedia: el primer párrafo de un artículo, para contar qué es algo.'
	},
	{
		def: LUZ,
		label: 'Precio de la luz',
		why: 'Para «¿a qué hora pongo la lavadora?»: el precio de cada hora de hoy (y de mañana, por la tarde).'
	}
];
