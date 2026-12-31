import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { movie, movieInfo, moviePoster, movieProgress, movieTitle } from '#lib/server/db/schema.ts';
import { compareTitles, letterStops } from '#lib/film-search.ts';
import { mpvEnabled } from '#lib/server/cinema/mpv.ts';
import { posterVersion } from '#lib/server/cinema/posters.ts';
import { cinemaRoot } from '#lib/server/library/paths.ts';
import { allowedMovies } from '#lib/server/kids.ts';

export const load: PageServerLoad = async ({ locals }) => {
	if (!mpvEnabled || !cinemaRoot) error(404, 'No hay películas que ver en el salón');
	const films = await db
		.select({
			id: movie.id,
			title: movieTitle,
			year: movie.year,
			durationSec: movie.durationSec,
			/** Its poster's version, for its address; null, none. */
			poster: posterVersion,
			positionSec: movieProgress.positionSec,
			completed: movieProgress.completed
		})
		.from(movie)
		.leftJoin(
			movieProgress,
			and(eq(movieProgress.movieId, movie.id), eq(movieProgress.userId, locals.user!.id))
		)
		.leftJoin(movieInfo, eq(movieInfo.movieId, movie.id))
		.leftJoin(moviePoster, eq(moviePoster.movieId, movie.id))
		.where(and(eq(movie.status, 'ready'), eq(movie.missing, false), allowedMovies()));
	const started = (f: (typeof films)[number]) => !f.completed && (f.positionSec ?? 0) > 0;
	const sorted = films.sort(
		(a, b) => Number(started(b)) - Number(started(a)) || compareTitles(a, b)
	);
	return {
		// The ones half watched first, then all by title.
		films: sorted,
		/** Each letter's first film: one half watched, up there, only if there is no other. */
		letters: letterStops([
			...sorted.filter((f) => !started(f)),
			...sorted.filter((f) => started(f))
		])
	};
};
