import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isKid } from '#lib/server/kids.ts';
import {
	makeUploadFolder,
	UPLOAD_PATH,
	uploadBase,
	uploadFolders,
	uploadRoom
} from '#lib/server/music/upload.ts';

/** Música → Subir (#776): where it can go, and how much fits. Adults only. */
export const load: PageServerLoad = async ({ locals, depends }) => {
	if (isKid(locals.user)) error(403, 'Solo los mayores pueden subir música');
	depends('musica:subir');
	const base = await uploadBase();
	return {
		/** '' any folder of the music; `Subidas`, only that one (an old compose.prod.yaml); null, none. */
		base,
		endpoint: UPLOAD_PATH,
		folders: base === null ? [] : await uploadFolders(base),
		room: base === null ? 0 : await uploadRoom(base)
	};
};

export const actions: Actions = {
	/** «Crear carpeta», inside the one chosen (or the top). */
	folder: async ({ request, locals }) => {
		if (isKid(locals.user)) error(403, 'Solo los mayores pueden subir música');
		const base = await uploadBase();
		if (base === null)
			return fail(503, { problem: 'No se puede escribir en la carpeta de música' });
		const form = await request.formData();
		const made = await makeUploadFolder(
			base,
			String(form.get('parent') ?? ''),
			String(form.get('name') ?? '')
		);
		if (!made) return fail(400, { problem: 'Ese nombre no vale para una carpeta' });
		return { made };
	}
};
