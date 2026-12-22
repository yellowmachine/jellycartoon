import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Server } from '@tus/server';
import { musicRoot } from '#lib/server/library/paths.ts';
import { makeUploadServer, roomIn, writable } from '#lib/server/uploads/tus.ts';
import { cleanRelative, UPLOADS, uploadTarget } from './upload-paths.ts';
import { scanMusic, settledUploads } from './scan.ts';

/**
 * Música → Subir (#776): files or whole folders sent from the browser, at home only (the tunnel
 * lets through only /rest and /api/v1, deploy/Caddyfile), with tus (uploads/tus.ts).
 *
 * Into `Subidas/` of the music folder, the only part of it mounted writable (compose.prod.yaml):
 * what was already there is never touched. The pieces wait in `Subidas/.parciales` (the scan skips
 * names with a dot), on the same disk, so a finished one is moved, not copied.
 */

export { UPLOADS };
export const UPLOAD_PATH = '/api/musica/subir';
export const uploadsRoot = musicRoot && path.join(musicRoot, UPLOADS);
const partialsDir = uploadsRoot && path.join(uploadsRoot, '.parciales');

/** Always left free on the disk. */
const KEEP_FREE = 2 * 1024 ** 3;
/** One file: a long FLAC is a few hundred MB, a whole disc in one file about 1 GB. */
const MAX_FILE = 4 * 1024 ** 3;

/** Whether Subidas can be written: mounted writable and the house's user its owner. */
export async function uploadsWritable() {
	return uploadsRoot ? writable(uploadsRoot) : false;
}

/** What can be uploaded, in bytes. */
export async function uploadRoom() {
	return uploadsRoot ? roomIn(uploadsRoot, KEEP_FREE) : 0;
}

/** The folders inside Subidas, to upload into: `Rock/Queen`, at most three deep. */
export async function uploadFolders(): Promise<string[]> {
	if (!uploadsRoot) return [];
	const found: string[] = [];
	async function walk(dir: string, depth: number) {
		const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
		for (const e of entries) {
			if (!e.isDirectory() || e.name.startsWith('.')) continue;
			const rel = path.relative(uploadsRoot!, path.join(dir, e.name));
			found.push(rel);
			if (depth < 3) await walk(path.join(dir, e.name), depth + 1);
		}
	}
	await walk(uploadsRoot, 1);
	return found.sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
}

/** A new folder inside Subidas («Crear carpeta»): its path, or null if the name is not valid. */
export async function makeUploadFolder(parent: string, name: string) {
	const rel = cleanRelative(`${parent}/${name}`);
	if (!rel || !uploadsRoot || !cleanRelative(name)) return null;
	await mkdir(path.join(uploadsRoot, rel), { recursive: true });
	return rel;
}

let scanTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * The new ones into Música a few seconds after the last one: one scan for a whole disc. Twice if
 * one was already running, which may not have seen them.
 */
function scanSoon() {
	clearTimeout(scanTimer);
	scanTimer = setTimeout(async () => {
		await scanMusic().catch(() => {});
		if (settledUploads.size) await scanMusic().catch(() => {});
	}, 3000);
}

let server: Server | null = null;

/** The tus server, made on first use: only with a music folder. */
export function uploadServer() {
	if (server || !musicRoot || !uploadsRoot || !partialsDir) return server;
	server = makeUploadServer({
		path: UPLOAD_PATH,
		root: musicRoot,
		partials: partialsDir,
		maxFile: MAX_FILE,
		keepFree: KEEP_FREE,
		target: uploadTarget,
		notThese: 'No es un archivo de música',
		stored(relative) {
			settledUploads.add(relative);
			scanSoon();
		}
	});
	return server;
}
