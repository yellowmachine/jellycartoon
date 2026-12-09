import { afterEach, expect, test } from 'bun:test';
import type { MusicTrack } from '../music.ts';
import { anecdoteOf, djAnecdote } from './music-facts.ts';

/**
 * Modo DJ's anecdotes (#749), with Wikidata and Wikipedia faked: a band, a song of it, another
 * band's song of the same title, and an album without an article.
 */
const items: Record<
	string,
	{ description: string; label: string; performer?: string; wiki?: string }
> = {
	Qband: { label: 'Los Faroles', description: 'grupo de rock español', wiki: 'Los Faroles' },
	Qsong: {
		label: 'Luz de gas',
		description: 'canción de Los Faroles',
		performer: 'Qband',
		wiki: 'Luz de gas (canción)'
	},
	Qother: {
		label: 'Intro',
		description: 'canción de otro grupo',
		performer: 'Qelse',
		wiki: 'Intro (canción)'
	},
	Qfaro: {
		label: 'Faro',
		description: 'sencillo de Los Faroles',
		performer: 'Qband',
		wiki: 'Faro (canción)'
	},
	Qalbum: { label: 'Mareas', description: 'álbum de Los Faroles', performer: 'Qband' }
};
const realFetch = globalThis.fetch;
let fetched: string[] = [];
let down = false;

function fakeWiki() {
	fetched = [];
	globalThis.fetch = (async (input: string | URL) => {
		const url = new URL(String(input));
		fetched.push(url.hostname);
		if (down) throw new Error('sin red');
		if (url.hostname.endsWith('wikipedia.org')) {
			const title = decodeURIComponent(url.pathname.split('/').at(-1)!).replaceAll('_', ' ');
			return Response.json({ extract: `Resumen de ${title}.` });
		}
		const p = url.searchParams;
		if (p.get('action') === 'wbsearchentities') {
			const q = p.get('search')!;
			return Response.json({
				search: Object.entries(items)
					.filter(([, i]) => i.label === q)
					.map(([id, i]) => ({ id, description: i.description, match: { text: i.label } }))
			});
		}
		const entities = Object.fromEntries(
			p
				.get('ids')!
				.split('|')
				.map((id) => {
					const i = items[id]!;
					return [
						id,
						{
							id,
							claims: i.performer
								? {
										P175: [
											{ rank: 'normal', mainsnak: { datavalue: { value: { id: i.performer } } } }
										]
									}
								: {},
							sitelinks: i.wiki ? { eswiki: { title: i.wiki } } : {}
						}
					];
				})
		);
		return Response.json({ entities });
	}) as typeof fetch;
}

afterEach(() => {
	globalThis.fetch = realFetch;
	down = false;
});

const track = (title: string, album = 'Mareas', artist = 'Los Faroles'): MusicTrack => ({
	id: 1,
	title,
	artist,
	album,
	albumId: 3,
	number: null,
	durationSec: null,
	hasCover: false
});

test('la canción de ese grupo, de Wikipedia; y no se repite en unas horas: entonces, el grupo', async () => {
	fakeWiki();
	expect(await anecdoteOf(track('Luz de gas'), 'es')).toEqual({
		about: 'la canción «Luz de gas», de Los Faroles',
		text: 'Resumen de Luz de gas (canción).'
	});
	// The album has no article: next, the band.
	expect(await anecdoteOf(track('Luz de gas'), 'es')).toEqual({
		about: 'Los Faroles',
		text: 'Resumen de Los Faroles.'
	});
	expect(await anecdoteOf(track('Luz de gas'), 'es')).toBeNull();
});

test('una canción del mismo título de otro grupo no vale', async () => {
	fakeWiki();
	expect(await anecdoteOf(track('Intro', 'Mareas', 'Los Faroles'), 'es')).toBeNull();
});

test('un grupo que Wikidata no conoce, o sin red: nada, sin error', async () => {
	fakeWiki();
	expect(await anecdoteOf(track('Luz de gas', 'Mareas', 'Nadie'), 'es')).toBeNull();
	down = true;
	expect(await anecdoteOf(track('Otra', 'Otro', 'Otros'), 'es')).toBeNull();
});

test('solo una vez de cada tres, de la que viene; sin suerte, ni se busca', async () => {
	fakeWiki();
	expect(await djAnecdote([], track('Faro', 'Otro'), 'es', 0.9)).toBe('');
	expect(fetched).toEqual([]);
	const said = await djAnecdote([track('Nada')], track('Faro', 'Otro'), 'es', 0.1);
	expect(said).toContain(
		'De Wikipedia, sobre la canción «Faro», de Los Faroles: «Resumen de Faro (canción).»'
	);
	expect(said).toContain('cuenta en una frase algo curioso');
});
