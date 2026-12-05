import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { episode, movie, movieTitle, series } from '#lib/server/db/schema.ts';
import { inTurn, movieFrame } from '#lib/server/cinema/frames.ts';
import { frame, probe, type Probe } from '#lib/server/library/ffmpeg.ts';
import { hlsDir } from '#lib/server/library/paths.ts';
import { captionOf, FROM, parseSegments, segmentAt, TO } from './pick.ts';
import type { ScreensaverSet } from './sets.ts';

/**
 * A frame at random of the active set (#706): of a ready episode of its series, or of one of its
 * films, between the opening and the credits, at 1080p; kept in memory only. Of an episode, from one
 * segment of its HLS video (its init and that segment, ffmpeg's concat:): about 0.1 s, where
 * decoding from the start (thumbnail.ts) would take seconds. Almost black, another one.
 */

const WIDTH = 1920;
/** Under this a 1080p JPEG is nearly all one colour: a fade, a black scene. */
const MIN_BYTES = 40_000;
const TRIES = 4;

/** The episodes' streams, asked once each: the same for all of an episode's segments. */
const probes = new Map<number, Promise<Probe>>();

const random = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;

async function episodeFrame(id: number) {
	const dir = path.join(hlsDir(id), 'video');
	const segments = parseSegments(await readFile(path.join(dir, 'index.m3u8'), 'utf8'));
	if (!segments) return null;
	const segment = segmentAt(segments, Math.random());
	const input = `concat:${path.join(dir, segments.init)}|${path.join(dir, segment.file)}`;
	let info = probes.get(id);
	if (!info) {
		if (probes.size > 200) probes.clear();
		info = probe(input, undefined, false);
		info.catch(() => probes.delete(id));
		probes.set(id, info);
	}
	const known = await info;
	return inTurn(() => frame(input, known, 0, WIDTH));
}

export async function screensaverFrame(set: ScreensaverSet) {
	const [episodes, films] = await Promise.all([
		set.seriesIds.length
			? db
					.select({
						id: episode.id,
						series: series.title,
						season: episode.season,
						number: episode.number
					})
					.from(episode)
					.innerJoin(series, eq(series.id, episode.seriesId))
					.where(
						and(
							inArray(episode.seriesId, set.seriesIds),
							eq(episode.status, 'ready'),
							eq(episode.missing, false)
						)
					)
			: [],
		set.movieIds.length
			? db
					.select({
						id: movie.id,
						film: movieTitle,
						year: movie.year,
						durationSec: movie.durationSec
					})
					.from(movie)
					.where(
						and(
							inArray(movie.id, set.movieIds),
							eq(movie.status, 'ready'),
							eq(movie.missing, false)
						)
					)
			: []
	]);
	const items = [
		...episodes.map((e) => ({ kind: 'episode' as const, ...e })),
		...films.map((f) => ({ kind: 'movie' as const, ...f }))
	];
	if (!items.length) return null;
	let last: { jpeg: Buffer; caption: string } | null = null;
	for (let i = 0; i < TRIES; i++) {
		const item = random(items);
		try {
			const jpeg =
				item.kind === 'episode'
					? await episodeFrame(item.id)
					: item.durationSec
						? await movieFrame(
								item.id,
								item.durationSec * (FROM + (TO - FROM) * Math.random()),
								WIDTH
							)
						: null;
			if (!jpeg) continue;
			last = { jpeg, caption: captionOf(item) };
			if (jpeg.length >= MIN_BYTES) return last;
		} catch {
			// One that fails (its folder gone, a broken file): another one.
		}
	}
	return last;
}
