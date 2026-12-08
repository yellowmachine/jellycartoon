import { expect, mock, test } from 'bun:test';
import type { Sounding } from 'comun/sounding.ts';
import type { Kitchen } from '#lib/server/fridge.ts';

/** What sounds now, for Preguntar (2026-12-08): the person's Música player, and the house. */
let house: Sounding[] | string = [];
mock.module('#lib/server/rules.ts', () => ({ soundingIn: async () => house }));
mock.module('#lib/server/music.ts', () => ({
	catalog: async () => [
		{
			id: 1,
			title: 'Top Gun',
			artist: 'Varios',
			hasCover: false,
			tracks: [
				{ id: 7, title: 'Danger Zone', artist: 'Kenny Loggins', albumId: 1, album: 'Top Gun' }
			]
		}
	]
}));
mock.module('#lib/server/own-music.ts', () => ({
	ownCatalog: async () => [
		{
			id: 2,
			title: 'Dirty Dancing',
			artist: 'Varios',
			year: 1987,
			tracks: [{ id: 3, title: 'Hungry Eyes', artist: 'Eric Carmen' }]
		}
	]
}));
mock.module('#lib/server/podcasts/podcasts.ts', () => ({
	episodeToPlay: async () => ({ podcastTitle: 'Nadie Sabe Nada', title: 'Episodio 12' })
}));
const { rememberQueue, forgetQueue } = await import('./music-now.ts');
const { describeSounding } = await import('./sounding-read.ts');

const k = { familyId: 'A', userId: 'ana', run: async () => null } as unknown as Kitchen;
const queue = (q: object) => ({
	trackIds: [],
	index: 0,
	positionSec: 0,
	shuffle: false,
	repeat: false,
	single: false,
	radio: null,
	podcast: null,
	changedBy: 'el móvil',
	playing: true,
	...q
});

test('a house song on the player, and what the house says', async () => {
	rememberQueue('ana', 'ana@x', 's', queue({ trackIds: [5, 7], index: 1 }));
	house = [{ what: 'tele', said: 'se está viendo «Friends» en el salón' }];
	expect(await describeSounding(k, 'ana')).toBe(
		'En su reproductor de Música de Seilide (el móvil): «Danger Zone», de Kenny Loggins (álbum «Top Gun»).\nEn casa: se está viendo «Friends» en el salón.'
	);
});

test('one of «Tu música», a podcast; paused or none, nothing; the house not known', async () => {
	rememberQueue('ana', 'ana@x', 's', queue({ entries: [7, { own: 3 }], entryIndex: 1 }));
	house = 'la familia no tiene casa conectada';
	expect(await describeSounding(k, 'ana')).toBe(
		'En su reproductor de Música de Seilide (el móvil): «Hungry Eyes», de Eric Carmen (álbum «Dirty Dancing», 1987).\nEn casa no se sabe: la familia no tiene casa conectada.'
	);
	rememberQueue('ana', 'ana@x', 's', queue({ podcast: 9 }));
	expect(await describeSounding(k, 'ana')).toContain(
		'el podcast «Nadie Sabe Nada», episodio «Episodio 12»'
	);
	rememberQueue('ana', 'ana@x', 's', queue({ trackIds: [7], playing: false }));
	house = [];
	expect(await describeSounding(k, 'ana')).toBe(
		'En su reproductor de Música de Seilide no suena nada ahora.\nEn casa no suena nada.'
	);
	forgetQueue('ana');
});
