import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	askForClips,
	cancelClips,
	clipsOverview,
	pauseClips,
	remakeClips,
	removeClip,
	setClipsAtOnce
} from '#lib/server/game-clips.ts';
import { gamesRoot } from '#lib/server/library/paths.ts';
import { isSystem } from 'comun/game-systems.ts';

/** Juegos → Vídeos (#817): the batches of videos the house makes of its games. */
export const load: PageServerLoad = async () => {
	if (!gamesRoot) error(404, 'No hay carpeta de juegos (GAMES_DIR)');
	return { clips: await clipsOverview() };
};

const idOf = async (request: Request) => {
	const id = Number((await request.formData()).get('id'));
	return Number.isInteger(id) && id > 0 ? id : null;
};

export const actions: Actions = {
	/** A batch: the next so many of a console. */
	ask: async ({ request }) => {
		const form = await request.formData();
		const system = String(form.get('system') ?? '');
		const count = Number(form.get('count'));
		if (!isSystem(system)) return fail(400, { message: 'Elige una consola' });
		if (!Number.isInteger(count) || count < 1) return fail(400, { message: 'Elige cuántos' });
		if (!(await askForClips(system, count)))
			return fail(400, { message: 'De esa consola no queda ninguno por hacer' });
	},
	pause: async () => pauseClips(true),
	resume: async () => pauseClips(false),
	cancel: async () => cancelClips(),
	retry: async () => remakeClips(),
	atOnce: async ({ request }) => setClipsAtOnce(Number((await request.formData()).get('atOnce'))),
	remake: async ({ request }) => {
		const id = await idOf(request);
		if (!id) return fail(400, { message: 'Juego no válido' });
		await remakeClips(id);
	},
	remove: async ({ request }) => {
		const id = await idOf(request);
		if (!id) return fail(400, { message: 'Juego no válido' });
		await removeClip(id);
	}
};
