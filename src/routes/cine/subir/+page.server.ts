import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { movie, movieTitle } from '#lib/server/db/schema.ts';
import { FILM_UPLOAD_PATH, filmRoom, filmsWritable } from '#lib/server/cinema/film-upload.ts';
import { isKid } from '#lib/server/kids.ts';
import { cinemaRoot } from '#lib/server/library/paths.ts';

/** Cine → Subir (#785): what fits, and the films there are, to say if one is there already. */
export const load: PageServerLoad = async ({ locals }) => {
	if (isKid(locals.user)) error(403, 'Solo los mayores pueden subir películas');
	if (!cinemaRoot) error(404, 'No hay carpeta de películas (CINEMA_DIR)');
	const writable = await filmsWritable();
	return {
		writable,
		endpoint: FILM_UPLOAD_PATH,
		room: writable ? await filmRoom() : 0,
		films: await db
			.select({ title: movieTitle, year: movie.year })
			.from(movie)
			.where(eq(movie.missing, false))
	};
};
