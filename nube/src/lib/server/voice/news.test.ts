import { describe, expect, test } from 'bun:test';
import type { VoiceNewsItem } from '#lib/server/greader.ts';
import { HEADLINES, newsAnswer, pickNews, queryWords } from './news.ts';

const item = (id: number, title: string, group: string, text = ''): VoiceNewsItem => ({
	id: `tag:google.com,2005:reader/item/${id}`,
	title,
	url: `https://ejemplo.es/${id}`,
	at: new Date(Date.now() - id * 3_600_000).toISOString(),
	source: group === 'Deportes' ? 'Marca' : 'El País',
	group,
	text
});

// Newest first, as the reader gives them.
const items = [
	item(1, 'La DANA deja lluvias en Valencia', 'España', 'Aemet mantiene el aviso rojo en la costa'),
	item(2, 'El Gobierno aprueba los presupuestos', 'España'),
	item(3, 'El Real Madrid gana en Mestalla', 'Deportes', 'Partido en Valencia'),
	item(4, 'Más lluvias el fin de semana', 'España', 'La DANA sigue en el Mediterráneo'),
	item(5, 'Alcaraz, a la final', 'Deportes')
];

describe('the house’s news for the voice (#702)', () => {
	test('the words that matter, accents and case aside', () => {
		expect(queryWords('¿Qué ha pasado con la DANA en Valencia?')).toEqual(['dana', 'valencia']);
		expect(queryWords('noticias de hoy')).toEqual([]);
	});

	test('nothing asked: the newest of each folder in turn', () => {
		expect(pickNews(items, '').map((i) => i.title)).toEqual([
			'La DANA deja lluvias en Valencia',
			'El Real Madrid gana en Mestalla',
			'El Gobierno aprueba los presupuestos'
		]);
		expect(pickNews(items, '')).toHaveLength(HEADLINES);
	});

	test('something asked: those with most of its words, in the title or the text', () => {
		expect(pickNews(items, 'DANA Valencia').map((i) => i.title)).toEqual([
			'La DANA deja lluvias en Valencia'
		]);
		expect(pickNews(items, 'la dana').map((i) => i.title)).toEqual([
			'La DANA deja lluvias en Valencia',
			'Más lluvias el fin de semana'
		]);
		expect(pickNews(items, 'elecciones en Francia')).toEqual([]);
	});

	test('what the AI is given: titles, source, how fresh, and the start of the text', () => {
		const said = newsAnswer(pickNews(items, 'DANA Valencia'), 'DANA Valencia');
		expect(said).toContain('La DANA deja lluvias en Valencia (El País, hace 1 h): Aemet mantiene');
		expect(newsAnswer([], 'Francia')).toContain('No hay nada de «Francia»');
	});
});
