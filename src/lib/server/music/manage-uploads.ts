import { rename, rm, rmdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, notExists, or, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { album, track } from '#lib/server/db/schema.ts';
import { musicRoot, opusFile } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';
import { cleanRelative, insideUploads, UPLOADS } from './upload-paths.ts';
import { isOpus } from './tags.ts';

/**
 * What was uploaded (#776), changed from Música → Carpetas: a folder renamed, a folder or one
 * audio deleted, without asking twice (the page does). Only inside Subidas, the only part of the
 * music mounted writable: the rest cannot be touched, by the app nor by a mistake here.
 */

const under = (column: typeof track.path | typeof album.folder, folder: string) =>
	or(eq(column, folder), sql`starts_with(${column}, ${`${folder}/`})`);

/**
 * Its audios as gone, as the scan leaves an audio deleted by hand: hidden everywhere, kept in the
 * lists in case it comes back. Their Opus copies deleted: nothing would play them.
 */
async function forget(where: ReturnType<typeof under>) {
	const gone = await db
		.update(track)
		.set({ missing: true })
		.where(where)
		.returning({ id: track.id, path: track.path });
	for (const t of gone) {
		if (isOpus(t.path)) continue;
		await rm(opusFile(t.id), { force: true });
		await db.update(track).set({ opus: 'pending' }).where(eq(track.id, t.id));
	}
	return gone.length;
}

/** The folders left empty above what was deleted, up to Subidas (kept). */
async function pruneEmpty(folder: string) {
	for (let f = folder; insideUploads(f) === f; f = path.posix.dirname(f)) {
		// Not empty (or gone): stop there.
		if (
			!(await rmdir(path.join(musicRoot!, f)).then(
				() => true,
				() => false
			))
		)
			return;
	}
}

/** A folder inside Subidas, with everything in it. Its parent, to go back to; null if not one. */
export async function deleteUploadFolder(folder: string) {
	const clean = insideUploads(folder);
	if (!clean || !musicRoot) return null;
	await rm(path.join(musicRoot, clean), { recursive: true, force: true });
	const gone = await forget(under(track.path, clean));
	await pruneEmpty(path.posix.dirname(clean));
	log.info('música', `Borrada de Subidas la carpeta ${clean}`, { tracks: gone });
	return path.posix.dirname(clean);
}

/** One audio, by its id: only if it is inside Subidas. Its folder; null if not one. */
export async function deleteUploadTrack(id: number) {
	const [row] = await db.select({ path: track.path }).from(track).where(eq(track.id, id));
	const clean = row && insideUploads(row.path);
	if (!clean || clean !== row.path || !musicRoot) return null;
	await rm(path.join(musicRoot, clean), { force: true });
	await forget(eq(track.id, id));
	await pruneEmpty(path.posix.dirname(clean));
	log.info('música', `Borrado de Subidas ${clean}`);
	return path.posix.dirname(clean);
}

export type RenameResult = { path: string } | { problem: string };

/**
 * A folder inside Subidas, with a new name, in the same place. Its audios keep who they are (lists,
 * where each one was left, covers): their paths changed in the database, not found again as new.
 */
export async function renameUploadFolder(folder: string, name: string): Promise<RenameResult> {
	const clean = insideUploads(folder);
	const newName = cleanRelative(name);
	if (!clean || !musicRoot) return { problem: 'Esa carpeta no se puede cambiar' };
	if (!newName || newName.includes('/')) return { problem: 'Ese nombre no vale para una carpeta' };
	const next = path.posix.join(path.posix.dirname(clean), newName);
	if (next === clean) return { path: clean };
	const taken = await stat(path.join(musicRoot, next)).then(
		() => true,
		() => false
	);
	if (taken) return { problem: 'Ya hay una carpeta con ese nombre' };
	const moved = (column: typeof track.path | typeof album.folder) =>
		sql`${next} || substr(${column}, ${clean.length + 1})`;
	// The database first and the folder last, in one go: if the folder cannot be moved, nothing
	// changed in the database either.
	await db.transaction(async (tx) => {
		// Deleted before with that name (their rows kept for if they came back): their place is
		// this folder's now.
		await tx.delete(track).where(and(under(track.path, next), eq(track.missing, true)));
		await tx
			.delete(album)
			.where(
				and(
					under(album.folder, next),
					notExists(tx.select().from(track).where(eq(track.albumId, album.id)))
				)
			);
		await tx
			.update(track)
			.set({ path: moved(track.path) })
			.where(under(track.path, clean));
		await tx
			.update(album)
			.set({ folder: moved(album.folder) })
			.where(under(album.folder, clean));
		await rename(path.join(musicRoot!, clean), path.join(musicRoot!, next));
	});
	log.info('música', `Renombrada en Subidas ${clean} → ${next}`);
	return { path: next };
}

/** For the page: this folder can be renamed or deleted (inside Subidas, not Subidas itself). */
export const folderChangeable = (folder: string) => insideUploads(folder) === folder;
/** For the page: the audios right in this folder can be deleted (Subidas or inside it). */
export const tracksChangeable = (folder: string) => folder === UPLOADS || folderChangeable(folder);
