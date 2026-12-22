import { error, type RequestHandler } from '@sveltejs/kit';
import { isKid } from '#lib/server/kids.ts';
import { filmsWritable, filmUploadServer } from '#lib/server/cinema/film-upload.ts';

/**
 * Cine → Subir (#785): the tus protocol (uploads/tus.ts), each of its requests as it comes.
 * Adults only, with their session (hooks.server.ts); at home only, since the tunnel does not let
 * /api/ through but /api/v1 (deploy/Caddyfile).
 */
const handle: RequestHandler = async ({ request, locals }) => {
	if (!locals.user || isKid(locals.user)) error(403, 'Solo los mayores pueden subir películas');
	const server = filmUploadServer();
	if (!server) error(404, 'No hay carpeta de películas (CINEMA_DIR)');
	if (!(await filmsWritable())) error(503, 'No se puede escribir en la carpeta de Cine');
	return server.handleWeb(request);
};

export const POST = handle;
export const PATCH = handle;
export const HEAD = handle;
export const DELETE = handle;
export const OPTIONS = handle;
