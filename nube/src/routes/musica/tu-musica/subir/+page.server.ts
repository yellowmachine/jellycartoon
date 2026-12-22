import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { withFamily } from '#lib/server/family.ts';
import { sourceView } from '#lib/server/own-music.ts';
import { OWN_UPLOAD_PATH } from '#lib/server/own-music-upload.ts';
import { ownFolders, tryWriting } from '#lib/server/own-music-upload-family.ts';

/** Música → Subir (#786), into the family's own bucket when it is this person's source: where to. */
export const load: PageServerLoad = async ({ locals, parent }) => {
	if ((await parent()).source !== 'propia') redirect(307, '/musica');
	const { familyId, role } = await withFamily(locals.user!.id, async (_, m) => m);
	if (role === 'peque') redirect(307, '/musica/tu-musica');
	const source = await sourceView(familyId);
	if (!source) redirect(307, '/musica');
	return {
		endpoint: OWN_UPLOAD_PATH,
		canWrite: source.canWrite,
		label: source.label,
		admin: role === 'admin',
		folders: await ownFolders(familyId)
	};
};

export const actions: Actions = {
	/** «Comprobar otra vez»: whether its keys can write now. */
	default: async ({ locals }) => {
		const { familyId, role } = await withFamily(locals.user!.id, async (_, m) => m);
		if (role === 'peque') error(403, 'Solo los mayores pueden subir música');
		const tried = await tryWriting(familyId);
		if ('problem' in tried) return fail(502, { problem: tried.problem });
		if (!tried.canWrite) return fail(409, { problem: 'Todavía no pueden escribir' });
		return { problem: null };
	}
};
