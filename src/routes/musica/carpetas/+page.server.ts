import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { folderUrl } from 'comun/music.ts';
import { isKid } from '#lib/server/kids.ts';
import { musicFolder } from '#lib/server/music/albums.ts';
import {
	changeableTracks,
	deleteUploadFolder,
	deleteUploadTrack,
	folderChangeable,
	renameUploadFolder
} from '#lib/server/music/manage-uploads.ts';
import { uploadBase } from '#lib/server/music/upload.ts';

/** Música → Carpetas: a folder of the music as it is on disk (`?ruta=`), with what has no album. */
export const load: PageServerLoad = async ({ url, locals }) => {
	const ruta = url.searchParams.get('ruta') ?? '';
	// Nothing at all (the last of it deleted, #776): the top, empty, not a 404.
	const folder =
		(await musicFolder(ruta)) ??
		(ruta ? null : { path: '', name: 'Música', folders: [], tracks: [] });
	if (!folder) error(404, 'En esa carpeta no hay audios');
	// What was uploaded (#776) can be renamed and deleted here, by the adults.
	const base = isKid(locals.user) ? null : await uploadBase();
	return {
		folder,
		changeFolder: base !== null && (await folderChangeable(folder.path, base)),
		/** Their ids. */
		changeTracks:
			base === null
				? []
				: (
						await changeableTracks(
							folder.tracks.map((t) => t.id),
							base
						)
					).map((t) => t.id)
	};
};

/** The nearest folder up from this one that still has something to play: '' at the top. */
async function stillThere(folder: string) {
	for (let f = folder; f && f !== '.'; f = f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '')
		if (await musicFolder(f)) return f;
	return '';
}

async function adult(locals: App.Locals) {
	if (isKid(locals.user)) error(403, 'Solo los mayores pueden cambiar la música');
	const base = await uploadBase();
	if (base === null) error(503, 'No se puede escribir en la carpeta de música');
	return base;
}

export const actions: Actions = {
	rename: async ({ request, locals }) => {
		const base = await adult(locals);
		const form = await request.formData();
		const result = await renameUploadFolder(
			String(form.get('path') ?? ''),
			String(form.get('name') ?? ''),
			base
		);
		if ('problem' in result) return fail(400, { problem: result.problem });
		redirect(303, folderUrl(result.path));
	},
	deleteFolder: async ({ request, locals }) => {
		const base = await adult(locals);
		const form = await request.formData();
		const parent = await deleteUploadFolder(String(form.get('path') ?? ''), base);
		if (parent === null) return fail(400, { problem: 'Esa carpeta no se puede borrar' });
		redirect(303, folderUrl(await stillThere(parent)));
	},
	deleteTrack: async ({ request, locals }) => {
		const base = await adult(locals);
		const form = await request.formData();
		const folder = await deleteUploadTrack(Number(form.get('id')), base);
		if (folder === null) return fail(400, { problem: 'Ese audio no se puede borrar' });
		redirect(303, folderUrl(await stillThere(folder)));
	}
};
