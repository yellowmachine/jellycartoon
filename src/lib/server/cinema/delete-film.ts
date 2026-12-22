import { readdir, rm, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { movie, subtitleJob } from '#lib/server/db/schema.ts';
import { cinemaRoot, movieClipDir, movieFile, movieSubsDir } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';

/**
 * A film's file deleted for good (#785), any of Cine's. The film is left as the scan leaves one
 * whose file was deleted by hand: hidden everywhere, but what was watched of it still counts, and
 * uploaded again it gets back its info and tags. Throws if the file cannot be deleted.
 */
export async function deleteFilm(id: number) {
	const [film] = await db
		.select({ path: movie.path, size: movie.size })
		.from(movie)
		.where(and(eq(movie.id, id), eq(movie.missing, false)));
	if (!film || !cinemaRoot) return false;

	// `force`: already gone, by hand.
	await rm(movieFile(film.path), { force: true });
	await db.update(movie).set({ missing: true }).where(eq(movie.id, id));

	// Made from it: another file under its name could be another version.
	await db
		.delete(subtitleJob)
		.where(and(eq(subtitleJob.movieId, id), eq(subtitleJob.state, 'queued')));
	await rm(movieSubsDir(id), { recursive: true, force: true });
	for (const clip of await readdir(movieClipDir).catch(() => [] as string[]))
		if (clip.startsWith(`${id}-`)) await rm(path.join(movieClipDir, clip), { force: true });

	// Its own folder, once empty: with anything else in it, it stays.
	for (let dir = path.dirname(film.path); dir !== '.'; dir = path.dirname(dir)) {
		const empty = await rmdir(movieFile(dir)).then(
			() => true,
			() => false
		);
		if (!empty) break;
	}
	log.info('cine', `Borrada ${film.path}`, { movieId: id, bytes: film.size });
	return true;
}
