import { error, type RequestHandler } from '@sveltejs/kit';
import { isKid } from '#lib/server/kids.ts';
import { uploadServer, uploadsWritable } from '#lib/server/music/upload.ts';

/**
 * Música → Subir (#776): the tus protocol (upload.ts), each of its requests as it comes. Adults
 * only, with their session (hooks.server.ts); at home only, since the tunnel does not let /api/
 * through but /api/v1 (deploy/Caddyfile).
 */
const handle: RequestHandler = async ({ request, locals }) => {
	if (!locals.user || isKid(locals.user)) error(403, 'Solo los mayores pueden subir música');
	const server = uploadServer();
	if (!server) error(404, 'No hay carpeta de música (MUSIC_DIR)');
	if (!(await uploadsWritable())) error(503, 'No se puede escribir en Subidas');
	return server.handleWeb(request);
};

export const POST = handle;
export const PATCH = handle;
export const HEAD = handle;
export const DELETE = handle;
export const OPTIONS = handle;
