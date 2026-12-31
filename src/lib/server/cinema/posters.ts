import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { and, asc, eq, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { filmPosters, wikimediaImage } from 'comun/wikidata/wikidata.ts';
import { db } from '#lib/server/db/index.ts';
import { movie, movieInfo, moviePoster } from '#lib/server/db/schema.ts';
import { imageAsJpeg } from '#lib/server/library/ffmpeg.ts';
import { moviePosterFile } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';

/**
 * The films' posters (#820): the one in the film's article of the English Wikipedia, found through
 * its Wikidata item, so never by its title; or the one uploaded by hand. They have an owner: they
 * stay in the house.
 */

/** Enough for the TV; Wikipedia's are usually smaller. */
const WIDTH = 800;
/** Wikipedia's API takes up to 50 articles per request. */
const BATCH = 50;
/** Between one image and the next. */
const PAUSE_MS = 1000;
/** Those without one are looked for again after this: articles get theirs with time. */
const AGAIN_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * For queries with `moviePoster` and `movieInfo` joined: which poster the film shows, as a word
 * for its address that changes with it; null, none. Wikipedia's, only while the film is still the
 * one it was looked for with.
 */
export const posterVersion = sql<string | null>`case
	when ${moviePoster.ownAt} is not null
		then 'p' || floor(extract(epoch from ${moviePoster.ownAt}) * 1000)::bigint
	when ${moviePoster.foundAt} is not null and ${moviePoster.wikidataId} = ${movieInfo.wikidataId}
		then 'w' || floor(extract(epoch from ${moviePoster.foundAt}) * 1000)::bigint
	end`;

/** The film's poster: its version and whether it was uploaded by hand. */
export async function posterFor(movieId: number) {
	const [row] = await db
		.select({ version: posterVersion })
		.from(moviePoster)
		.leftJoin(movieInfo, eq(movieInfo.movieId, moviePoster.movieId))
		.where(eq(moviePoster.movieId, movieId));
	const version = row?.version ?? null;
	return { version, own: version?.startsWith('p') ?? false };
}

let running: Promise<void> | null = null;
let again = false;

/** Looks for the posters missing, in the background: after the films' info, and at the start. */
export function wakePosters() {
	again = true;
	running ??= (async () => {
		// Asked for while looking (another film's info came): another round.
		while (again) {
			again = false;
			await findPosters();
		}
	})()
		.catch((error) =>
			log.warn('cine', 'No se pudieron buscar los carteles: se intentará más tarde', { error })
		)
		.finally(() => (running = null));
}

async function findPosters() {
	// One that fails is left for the next time, not tried again and again.
	const failed = new Set<number>();
	let kept = 0;
	for (;;) {
		const due = await db
			.select({ movieId: movieInfo.movieId, wikidataId: movieInfo.wikidataId })
			.from(movieInfo)
			.innerJoin(movie, eq(movie.id, movieInfo.movieId))
			.leftJoin(moviePoster, eq(moviePoster.movieId, movieInfo.movieId))
			.where(
				and(
					eq(movie.missing, false),
					eq(movieInfo.status, 'found'),
					isNotNull(movieInfo.wikidataId),
					or(
						sql`${moviePoster.wikidataId} is distinct from ${movieInfo.wikidataId}`,
						and(
							isNull(moviePoster.foundAt),
							lt(moviePoster.checkedAt, new Date(Date.now() - AGAIN_MS))
						)
					)
				)
			)
			.orderBy(asc(movieInfo.movieId));
		const batch = due.filter((f) => !failed.has(f.movieId)).slice(0, BATCH);
		if (!batch.length) break;
		const posters = await filmPosters([...new Set(batch.map((f) => f.wikidataId!))]);
		for (const { movieId, wikidataId } of batch) {
			const url = posters.get(wikidataId!) ?? null;
			try {
				if (url) {
					await keep(movieId, 'wikipedia', await wikimediaImage(url));
					kept++;
				}
				const now = new Date();
				const row = { wikidataId, checkedAt: now, foundAt: url ? now : null };
				await db
					.insert(moviePoster)
					.values({ movieId, ...row })
					.onConflictDoUpdate({ target: moviePoster.movieId, set: row });
			} catch (error) {
				failed.add(movieId);
				log.warn('cine', 'No se pudo guardar el cartel de una película', { movieId, url, error });
			}
			if (url) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
		}
	}
	if (kept) log.info('cine', `Carteles nuevos: ${kept}`);
}

/** Written aside and then renamed: the page never gets half an image. */
async function keep(movieId: number, from: 'wikipedia' | 'propio', image: Uint8Array) {
	const file = moviePosterFile(movieId, from);
	await mkdir(path.dirname(file), { recursive: true });
	const work = await mkdtemp(path.join(path.dirname(file), '.nuevo-'));
	try {
		await writeFile(path.join(work, 'original'), image);
		await imageAsJpeg(path.join(work, 'original'), path.join(work, 'cartel.jpg'), WIDTH);
		await rename(path.join(work, 'cartel.jpg'), file);
	} finally {
		await rm(work, { recursive: true, force: true });
	}
}

/** JPEG, PNG or WebP, by its first bytes: what a poster is uploaded as. */
export function isPosterImage(bytes: Uint8Array) {
	const starts = (signature: number[], at = 0) => signature.every((b, i) => bytes[at + i] === b);
	return (
		starts([0xff, 0xd8, 0xff]) ||
		starts([0x89, 0x50, 0x4e, 0x47]) ||
		(starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8))
	);
}

/** This one from now on. */
export async function useOwnPoster(movieId: number, image: Uint8Array) {
	await keep(movieId, 'propio', image);
	const row = { ownAt: new Date() };
	await db
		.insert(moviePoster)
		.values({ movieId, ...row })
		.onConflictDoUpdate({ target: moviePoster.movieId, set: row });
}

/** Back to Wikipedia's, if there is one. */
export async function dropOwnPoster(movieId: number) {
	await db.update(moviePoster).set({ ownAt: null }).where(eq(moviePoster.movieId, movieId));
	await rm(moviePosterFile(movieId, 'propio'), { force: true });
}
