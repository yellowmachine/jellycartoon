import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fileResponse } from 'comun/server/file-response.ts';
import { posterFor } from '#lib/server/cinema/posters.ts';
import { moviePosterFile } from '#lib/server/library/paths.ts';

/** A film's poster (#820). Its address carries its version (`?v=`), so it is cached for good. */
export const GET: RequestHandler = async ({ params, request, url }) => {
	const id = Number(params.id);
	const { version, own } = await posterFor(id);
	if (!version) error(404, 'Sin cartel');
	return fileResponse(
		request,
		moviePosterFile(id, own ? 'propio' : 'wikipedia'),
		'image/jpeg',
		url.searchParams.get('v') === version
			? 'private, max-age=31536000, immutable'
			: 'private, no-cache'
	);
};
