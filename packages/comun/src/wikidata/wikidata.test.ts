import { expect, test } from 'bun:test';
import { cleanLabel, nameFilmExtras, posterOf, rawFilmExtras, type Entity } from './wikidata.ts';

const item = (id: string, qualifiers?: Record<string, unknown>) => ({
	mainsnak: { datavalue: { value: { id } } },
	rank: 'normal',
	qualifiers: qualifiers
		? Object.fromEntries(
				Object.entries(qualifiers).map(([k, v]) => [k, [{ datavalue: { value: v } }]])
			)
		: undefined
});

test('awards with their year, sagas in order, crew and black and white', () => {
	const entity: Entity = {
		id: 'Q1',
		claims: {
			P166: [item('Qoscar', { P585: { time: '+1986-03-24T00:00:00Z' } })],
			P1411: [item('Qoscar'), item('Qguion', { P585: { time: '+1986-03-24T00:00:00Z' } })],
			P179: [item('Qsaga', { P1545: '2' })],
			P86: [item('Qsilvestri'), item('Qsilvestri')],
			P462: [item('Q838368')],
			P31: [item('Q11424')]
		}
	};
	const names = new Map([
		['Qoscar', 'Óscar a la mejor edición de sonido'],
		['Qguion', 'Óscar al mejor guion original'],
		['Qsaga', 'Regreso al futuro'],
		['Qsilvestri', 'Alan Silvestri']
	]);
	expect(nameFilmExtras(rawFilmExtras(entity), names)).toEqual({
		awards: [
			{ name: 'Óscar a la mejor edición de sonido', year: 1986, won: true },
			// Won: not listed again as a nomination.
			{ name: 'Óscar al mejor guion original', year: 1986, won: false }
		],
		sagas: [{ name: 'Regreso al futuro', order: 2 }],
		writers: [],
		composers: ['Alan Silvestri'],
		cinematographers: [],
		blackAndWhite: true,
		silent: false
	});
});

test('labels cleaned, and rankings are no saga', () => {
	expect(cleanLabel('Anexo:Premio Annie a la mejor película animada')).toBe(
		'Premio Annie a la mejor película animada'
	);
	expect(cleanLabel('premio Hugo a la mejor presentación dramática')).toBe(
		'Premio Hugo a la mejor presentación dramática'
	);
	const entity: Entity = {
		id: 'Q2',
		claims: { P179: [item('Qghibli'), item('Qbbc', { P1545: '4' })] }
	};
	const names = new Map([
		['Qghibli', 'Studio Ghibli Feature Films'],
		['Qbbc', 'lista de las 100 mejores películas del siglo XXI de la BBC']
	]);
	expect(nameFilmExtras(rawFilmExtras(entity), names).sagas).toEqual([
		{ name: 'Studio Ghibli Feature Films', order: null }
	]);
});

test("a film's poster: its infobox's image, only if it is taller than wide", () => {
	const source = 'https://upload.wikimedia.org/wikipedia/en/a/a1/Seven_Samurai_Poster.png';
	const page = (image: string, width = 266, height = 374) => ({
		title: 'Seven Samurai',
		pageimage: 'Seven_Samurai_Poster.png',
		thumbnail: { source, width, height },
		revisions: [
			{
				slots: {
					main: { content: `{{Infobox film\n| name = Seven Samurai\n| image =${image}\n}}` }
				}
			}
		]
	});
	expect(posterOf(page(' Seven Samurai Poster.png'))).toBe(source);
	expect(posterOf(page('File:Seven_Samurai_Poster.png'))).toBe(source);
	expect(posterOf(page('[[File:Seven Samurai Poster.png|thumb]]'))).toBe(source);
	const smaller =
		'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Vertigo.jpg/960px-Vertigo.jpg';
	const large = page('Seven Samurai Poster.png');
	expect(posterOf({ ...large, thumbnail: { source: smaller, width: 960, height: 1488 } })).toBe(
		smaller
	);
	const elsewhere = { source: 'https://example.com/a.jpg', width: 266, height: 374 };
	expect(posterOf({ ...large, thumbnail: elsewhere })).toBeNull();
	// The infobox has none: the article's main image is something else.
	expect(posterOf(page(''))).toBeNull();
	expect(posterOf(page(' Seven Samurai Poster.png', 960, 670))).toBeNull();
	expect(posterOf({ title: 'La vaquilla' })).toBeNull();
});
