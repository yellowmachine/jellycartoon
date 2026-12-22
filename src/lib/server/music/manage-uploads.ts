import { readdir, rename, rm, rmdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, inArray, notExists, or, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { album, track, uploadedTrack } from '#lib/server/db/schema.ts';
import { musicRoot, opusFile } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';
import { cleanRelative } from 'comun/upload-names.ts';
import { folderAsIs, insideUploads, UPLOADS, type UploadBase } from './upload-paths.ts';
import { isOpus } from './tags.ts';

/**
 * What was uploaded (#776), changed from Música → Carpetas: a folder renamed, a folder or one
 * audio deleted, without asking twice (the page does). Only what `uploaded_track` says came from
 * the browser, and a folder only if everything in it did: the rest of the music, put there by
 * hand, is never touched. And what is inside Subidas, where it all went before.
 */

/** A file uploaded, in its place: from now on it can be changed here. */
export async function rememberUpload(file: string, size: number) {
	await db
		.insert(uploadedTrack)
		.values({ path: file, size })
		.onConflictDoUpdate({ target: uploadedTrack.path, set: { size, uploadedAt: new Date() } });
}

type PathColumn = typeof track.path | typeof album.folder | typeof uploadedTrack.path;

const under = (column: PathColumn, folder: string) =>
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

/**
 * Whether every file in it, on the disk now, was uploaded: a cover or a song put by hand among
 * them, or a link, and it is not. Hidden files (a Mac's `.DS_Store`) do not count.
 */
async function allUploaded(folder: string) {
	const rows = await db.select().from(uploadedTrack).where(under(uploadedTrack.path, folder));
	const sizes = new Map(rows.map((r) => [r.path, r.size]));
	if (!sizes.size) return false;
	async function check(dir: string): Promise<boolean> {
		for (const e of await readdir(path.join(musicRoot!, dir), { withFileTypes: true })) {
			const file = `${dir}/${e.name}`;
			if (e.isDirectory()) {
				if (e.name.startsWith('.') || !(await check(file))) return false;
			} else if (e.name.startsWith('.')) continue;
			else if (!e.isFile() || (await stat(path.join(musicRoot!, file))).size !== sizes.get(file))
				return false;
		}
		return true;
	}
	return check(folder).catch(() => false);
}

/** This folder can be renamed or deleted (never the top, nor Subidas itself while it is the base). */
export async function folderChangeable(folder: string, base: UploadBase) {
	if (!folder || !musicRoot || folderAsIs(folder) !== folder) return false;
	if (insideUploads(folder)) return true;
	return !base && (await allUploaded(folder));
}

/** Of these audios, the ones that can be deleted: with their paths. */
export async function changeableTracks(ids: number[], base: UploadBase) {
	if (!ids.length) return [];
	const rows = await db
		.select({ id: track.id, path: track.path, uploaded: uploadedTrack.path })
		.from(track)
		.leftJoin(
			uploadedTrack,
			and(eq(uploadedTrack.path, track.path), eq(uploadedTrack.size, track.size))
		)
		.where(inArray(track.id, ids));
	return rows.filter((r) => insideUploads(r.path) || (!base && r.uploaded !== null));
}

/** The folders left empty above what was deleted, up to the top or Subidas (kept). */
async function pruneEmpty(folder: string) {
	for (let f = folder; f !== '.' && f !== UPLOADS; f = path.posix.dirname(f)) {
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

/** The folder above, as Carpetas names it: '' the top. */
const above = (file: string) => {
	const dir = path.posix.dirname(file);
	return dir === '.' ? '' : dir;
};

/** A folder uploaded, with everything in it. Its parent, to go back to; null if it may not be. */
export async function deleteUploadFolder(folder: string, base: UploadBase) {
	if (!musicRoot || !(await folderChangeable(folder, base))) return null;
	await rm(path.join(musicRoot, folder), { recursive: true, force: true });
	const gone = await forget(under(track.path, folder));
	await db.delete(uploadedTrack).where(under(uploadedTrack.path, folder));
	await pruneEmpty(path.posix.dirname(folder));
	log.info('música', `Borrada la carpeta subida ${folder}`, { tracks: gone });
	return above(folder);
}

/** One audio, by its id: only if it was uploaded. Its folder; null if it may not be. */
export async function deleteUploadTrack(id: number, base: UploadBase) {
	const [row] = await changeableTracks([id], base);
	if (!row || !musicRoot) return null;
	await rm(path.join(musicRoot, row.path), { force: true });
	await forget(eq(track.id, id));
	await db.delete(uploadedTrack).where(eq(uploadedTrack.path, row.path));
	await pruneEmpty(path.posix.dirname(row.path));
	log.info('música', `Borrado lo subido ${row.path}`);
	return above(row.path);
}

export type RenameResult = { path: string } | { problem: string };

/**
 * A folder uploaded, with a new name, in the same place. Its audios keep who they are (lists,
 * where each one was left, covers): their paths changed in the database, not found again as new.
 */
export async function renameUploadFolder(
	folder: string,
	name: string,
	base: UploadBase
): Promise<RenameResult> {
	const newName = cleanRelative(name);
	if (!musicRoot || !(await folderChangeable(folder, base)))
		return { problem: 'Esa carpeta no se puede cambiar' };
	if (!newName || newName.includes('/')) return { problem: 'Ese nombre no vale para una carpeta' };
	const next = path.posix.join(path.posix.dirname(folder), newName);
	if (next === folder) return { path: folder };
	const taken = await stat(path.join(musicRoot, next)).then(
		() => true,
		() => false
	);
	if (taken) return { problem: 'Ya hay una carpeta con ese nombre' };
	const moved = (column: PathColumn) => sql`${next} || substr(${column}, ${folder.length + 1})`;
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
			.where(under(track.path, folder));
		await tx
			.update(album)
			.set({ folder: moved(album.folder) })
			.where(under(album.folder, folder));
		await tx.delete(uploadedTrack).where(under(uploadedTrack.path, next));
		await tx
			.update(uploadedTrack)
			.set({ path: moved(uploadedTrack.path) })
			.where(under(uploadedTrack.path, folder));
		await rename(path.join(musicRoot!, folder), path.join(musicRoot!, next));
	});
	log.info('música', `Renombrada la carpeta subida ${folder} → ${next}`);
	return { path: next };
}
