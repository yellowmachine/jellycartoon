import { eq, gte, inArray } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import {
	episode,
	game,
	gameSession,
	movie,
	movieTitle,
	series,
	tvShortcut
} from '#lib/server/db/schema.ts';
import { remoteNow } from '#lib/server/cinema/mpv.ts';
import { snapcastNowLive } from '#lib/server/music/snapcast.ts';
import { CHANNELS } from 'comun/channels.ts';
import type { Sounding } from 'comun/sounding.ts';
import { browsersPlaying } from '#lib/server/playing-browsers.ts';

/**
 * What sounds in the house now (#708), for a rule's «salvo que haya algo sonando», as GET
 * /api/v1/ahora tells Seilide: the speakers (Snapcast), mpv in the living room, the house's
 * browsers playing (the TV, a tablet; not a phone, which may be anywhere), and a game being
 * played. Paused is not sounding.
 */

/** A game's page says it is there every half minute. */
const GAME_MS = 90_000;

/** «la TV», «el ordenador», «la tablet de la cocina»: «en la TV». */
const on = (device: string) => `en ${device}`;

async function browsersNow(now: number): Promise<Sounding[]> {
	const playing = browsersPlaying(now);
	if (!playing.length) return [];
	const ids = <K extends string>(key: K) =>
		playing.flatMap((p) => (key in p.target ? [(p.target as Record<K, number>)[key]] : []));
	const [episodeIds, movieIds, shortcutIds] = [ids('episodeId'), ids('movieId'), ids('shortcutId')];
	const [episodes, films, shortcuts] = await Promise.all([
		episodeIds.length
			? db
					.select({ id: episode.id, series: series.title })
					.from(episode)
					.innerJoin(series, eq(series.id, episode.seriesId))
					.where(inArray(episode.id, episodeIds))
			: [],
		movieIds.length
			? db
					.select({ id: movie.id, title: movieTitle })
					.from(movie)
					.where(inArray(movie.id, movieIds))
			: [],
		shortcutIds.length
			? db
					.select({ id: tvShortcut.id, name: tvShortcut.name })
					.from(tvShortcut)
					.where(inArray(tvShortcut.id, shortcutIds))
			: []
	]);
	return playing.map((p): Sounding => {
		const t = p.target;
		const title =
			'episodeId' in t
				? episodes.find((e) => e.id === t.episodeId)?.series
				: 'movieId' in t
					? films.find((m) => m.id === t.movieId)?.title
					: 'shortcutId' in t
						? shortcuts.find((s) => s.id === t.shortcutId)?.name
						: CHANNELS.find((c) => c.id === t.channelId)?.name;
		return {
			what: 'tele',
			said: `se está viendo ${title ? `«${title}»` : 'algo'} ${on(p.device)}`
		};
	});
}

async function speakersNow(): Promise<Sounding[]> {
	const s = await snapcastNowLive();
	if (!s?.active || s.paused) return [];
	if (s.episode) return [{ what: 'tele', said: `suena «${s.episode.subtitle}» por los altavoces` }];
	const title = s.radio
		? `la radio («${s.radio.name}»)`
		: s.track
			? `«${s.track.title}»${s.track.artist ? ` de ${s.track.artist}` : ''}`
			: 'música';
	return [{ what: 'musica', said: `suena ${title} por los altavoces` }];
}

async function salonNow(): Promise<Sounding[]> {
	const s = await remoteNow();
	if (!s?.active || s.paused) return [];
	const title = s.subtitle || s.title;
	return [
		{
			what: 'tele',
			said: `se está viendo ${title ? `«${title}»` : 'algo'} en el salón`
		}
	];
}

async function gamesNow(now: number): Promise<Sounding[]> {
	const rows = await db
		.selectDistinct({ title: game.title, file: game.file })
		.from(gameSession)
		.innerJoin(game, eq(game.id, gameSession.gameId))
		.where(gte(gameSession.endedAt, new Date(now - GAME_MS)));
	return rows.map((g) => ({
		what: 'tele',
		said: `se está jugando a «${g.title ?? g.file.replace(/\.[^.]+$/, '')}»`
	}));
}

/** All that sounds now; one source failing, the others still told. */
export async function soundingNow(): Promise<Sounding[]> {
	const now = Date.now();
	const parts = await Promise.allSettled([
		speakersNow(),
		salonNow(),
		browsersNow(now),
		gamesNow(now)
	]);
	return parts.flatMap((p) => (p.status === 'fulfilled' ? p.value : []));
}
