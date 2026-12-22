import { STATIONS } from 'comun/radio.ts';
import type { QueueSave } from 'comun/music.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { catalog } from '#lib/server/music.ts';
import { soundingQueue } from '#lib/server/music-now.ts';
import { ownCatalog } from '#lib/server/own-music.ts';
import { ownSongNames } from '#lib/server/own-music-names.ts';
import { episodeToPlay } from '#lib/server/podcasts/podcasts.ts';
import { soundingIn } from '#lib/server/rules.ts';

/**
 * What sounds now, for Preguntar (2026-12-08: «¿dónde se rodó la película de la canción que está
 * sonando?» was answered «no sé qué suena»): on this person's Música player in Seilide (its queue,
 * saved every 15 s, music-now.ts), and in the house (#708), as each tells it.
 */
export async function describeSounding(k: Kitchen, userId: string) {
	const mine = soundingQueue(userId);
	const player = mine
		? `En su reproductor de Música de Seilide (${mine.queue.changedBy}): ${await queueSaid(k, { id: userId, email: mine.email }, mine.queue)}.`
		: 'En su reproductor de Música de Seilide no suena nada ahora.';
	const house = await soundingIn(k.familyId);
	const home =
		typeof house === 'string'
			? `En casa no se sabe: ${house}.`
			: house.length
				? `En casa: ${house.map((s) => s.said).join('; ')}.`
				: 'En casa no suena nada.';
	return `${player}\n${home}`;
}

/** The one on in a queue, in words: «Título», de Artista (álbum «…»); a station; an episode. */
async function queueSaid(k: Kitchen, who: { id: string; email: string }, q: QueueSave) {
	if (q.radio) {
		const station = STATIONS.find((s) => s.uuid === q.radio);
		return station ? `la emisora ${station.name}` : 'una emisora de radio';
	}
	if (q.podcast) {
		const episode = await episodeToPlay(k, q.podcast).catch(() => null);
		return episode
			? `el podcast «${episode.podcastTitle}», episodio «${episode.title}»`
			: 'un podcast';
	}
	const entry = q.entries ? q.entries[q.entryIndex ?? 0] : q.trackIds[q.index];
	if (entry === undefined) return 'algo que no se sabe decir';
	try {
		if (typeof entry === 'object') {
			for (const a of await ownCatalog(k.familyId)) {
				const t = a.tracks.find((x) => x.id === entry.own);
				if (t)
					return `«${t.title}», de ${t.artist || a.artist} (álbum «${a.title}»${a.year ? `, ${a.year}` : ''})`;
			}
			// Of no album (downloaded from YouTube).
			const loose = (await ownSongNames(k, [entry.own])).get(entry.own);
			if (loose) return `«${loose.title}», de ${loose.artist}`;
		} else {
			for (const a of await catalog(who)) {
				const t = a.tracks.find((x) => x.id === entry);
				if (t) return `«${t.title}», de ${t.artist || a.artist} (álbum «${a.title}»)`;
			}
		}
	} catch {
		// Without the house: said as not known.
	}
	return 'una canción que no se sabe decir (la casa no contesta)';
}
