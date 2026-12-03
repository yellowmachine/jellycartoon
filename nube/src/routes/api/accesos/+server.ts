import { error, json } from '@sveltejs/kit';
import { stationBySlug } from 'comun/radio.ts';
import { stationsInfo } from '#lib/server/radio.ts';
import { ShortcutProblem, shortcuts } from '#lib/server/shortcuts.ts';
import type { RequestHandler } from './$types';

/**
 * The header's 📌 (#691), on any page: this one pinned (POST, its path and title) or unpinned
 * (DELETE, its id). Ajustes → Para mí renames and orders them.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) error(401, 'Entra primero');
	const body = (await request.json().catch(() => null)) as {
		path?: unknown;
		name?: unknown;
	} | null;
	if (typeof body?.path !== 'string' || typeof body.name !== 'string')
		error(400, 'Falta la página');
	try {
		return json(
			await shortcuts.pin(locals.user.id, {
				path: body.path,
				name: body.name,
				icon: await iconOf(body.path)
			})
		);
	} catch (err) {
		if (err instanceof ShortcutProblem) error(400, err.message);
		throw err;
	}
};

/**
 * Its own picture, if it has one (#691, phase 3): a station's (`/radio/cope`) logo, as Radio Browser has it (kept
 * by the server an hour). Otherwise, none: its section's icon.
 */
async function iconOf(path: string) {
	const parts = URL.parse(path, 'http://seilide')?.pathname.split('/') ?? [];
	if (parts.length !== 3 || parts[1] !== 'radio') return null;
	const station = stationBySlug(parts[2]!);
	if (!station) return null;
	return (await stationsInfo().catch(() => null))?.[station.uuid]?.favicon || null;
}

export const DELETE: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) error(401, 'Entra primero');
	const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
	if (typeof body?.id !== 'number') error(400, 'Falta cuál');
	await shortcuts.remove(locals.user.id, body.id);
	return json({ ok: true });
};
