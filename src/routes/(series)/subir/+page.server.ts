import { error } from '@sveltejs/kit';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.ts';
import { episode, series } from '#lib/server/db/schema.ts';
import { isKid } from '#lib/server/kids.ts';
import {
	SERIES_UPLOAD_PATH,
	seriesRoom,
	seriesWritable
} from '#lib/server/library/series-upload.ts';
import { workerStatus } from '#lib/server/library/worker.ts';

/**
 * Series → Subir (#785): the series there are, what fits, and what is left to convert. With
 * `?serie=`, the episodes that one has, to number after them and not send them again.
 */
export const load: PageServerLoad = async ({ locals, url, depends }) => {
	if (isKid(locals.user)) error(403, 'Solo los mayores pueden subir capítulos');
	depends('series:subir');
	const writable = await seriesWritable();
	const id = Number(url.searchParams.get('serie')) || null;
	const [list, existing] = await Promise.all([
		db
			.select({
				id: series.id,
				title: series.title,
				converting: sql<number>`count(${episode.id}) filter (where ${episode.status} in ('pending', 'processing') and not ${episode.missing})::int`
			})
			.from(series)
			.leftJoin(episode, eq(episode.seriesId, series.id))
			.groupBy(series.id)
			.orderBy(asc(sql`lower(${series.title})`)),
		id
			? db
					.select({ season: episode.season, number: episode.number, size: episode.sourceSize })
					.from(episode)
					.where(and(eq(episode.seriesId, id), eq(episode.missing, false)))
			: []
	]);
	return {
		writable,
		endpoint: SERIES_UPLOAD_PATH,
		room: writable ? await seriesRoom() : 0,
		series: list,
		selected: list.some((s) => s.id === id) ? id : null,
		existing,
		worker: workerStatus().state
	};
};
