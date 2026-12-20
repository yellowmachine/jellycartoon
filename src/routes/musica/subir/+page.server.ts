import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isKid } from '#lib/server/kids.ts';
import {
	freeBytes,
	KEEP_FREE,
	makeUploadFolder,
	UPLOAD_PATH,
	uploadFolders,
	uploadsWritable
} from '#lib/server/music/upload.ts';

/** Música → Subir (#776): where it can go, and how much fits. Adults only. */
export const load: PageServerLoad = async ({ locals, depends }) => {
	if (isKid(locals.user)) error(403, 'Solo los mayores pueden subir música');
	depends('musica:subir');
	const writable = await uploadsWritable();
	return {
		writable,
		endpoint: UPLOAD_PATH,
		folders: writable ? await uploadFolders() : [],
		// What can be uploaded: the disk's free space, less what is always left free.
		room: writable ? Math.max(0, (await freeBytes()) - KEEP_FREE) : 0
	};
};

export const actions: Actions = {
	/** «Crear carpeta», inside the one chosen (or Subidas itself). */
	folder: async ({ request, locals }) => {
		if (isKid(locals.user)) error(403, 'Solo los mayores pueden subir música');
		if (!(await uploadsWritable()))
			return fail(503, { problem: 'No se puede escribir en Subidas' });
		const form = await request.formData();
		const made = await makeUploadFolder(
			String(form.get('parent') ?? ''),
			String(form.get('name') ?? '')
		);
		if (!made) return fail(400, { problem: 'Ese nombre no vale para una carpeta' });
		return { made };
	}
};
