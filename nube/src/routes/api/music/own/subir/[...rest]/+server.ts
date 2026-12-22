import { error, type RequestHandler } from '@sveltejs/kit';
import { withFamily } from '#lib/server/family.ts';
import { handleUpload } from '#lib/server/own-music-upload-family.ts';

/**
 * Música → Subir into the family's own bucket (#786): the tus protocol (own-music-upload.ts), each
 * of its requests as it comes. The grown-ups only (kids.ts does not open it to a child either).
 */
const handle: RequestHandler = async ({ request, locals }) => {
	const { familyId, role } = await withFamily(locals.user!.id, async (_, m) => m);
	if (role === 'peque') error(403, 'Solo los mayores pueden subir música');
	return (await handleUpload(familyId, request)) ?? error(404, 'No hay almacenamiento');
};

export const POST = handle;
export const PATCH = handle;
export const HEAD = handle;
export const DELETE = handle;
export const OPTIONS = handle;
