import { mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Server } from '@tus/server';
import { musicRoot } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';
import { makeUploadServer, roomIn, writable } from '#lib/server/uploads/tus.ts';
import { rememberUpload } from './manage-uploads.ts';
import { newFolder, UPLOADS, uploadTarget, type UploadBase } from './upload-paths.ts';
import { scanMusic, settledUploads } from './scan.ts';

/**
 * Música → Subir (#776): files or whole folders sent from the browser, at home only (the tunnel
 * lets through only /rest and /api/v1, deploy/Caddyfile), with tus (uploads/tus.ts).
 *
 * Into any folder of the music; what was already there is never touched. The pieces wait in
 * `.parciales` (the scan skips names with a dot), on the same disk, so a finished one is moved, not
 * copied. A house that updated the app but not its compose.prod.yaml has the music read-only but
 * for `Subidas/`: there, only into it, as before.
 */

export const UPLOAD_PATH = '/api/musica/subir';
const PARTIALS = '.parciales';

/** Always left free on the disk. */
const KEEP_FREE = 2 * 1024 ** 3;
/** One file: a long FLAC is a few hundred MB, a whole disc in one file about 1 GB. */
const MAX_FILE = 4 * 1024 ** 3;

/** Where it can be written: all the music, only Subidas, or nowhere (null). */
export async function uploadBase(): Promise<UploadBase | null> {
	if (!musicRoot) return null;
	if (await writable(musicRoot)) return '';
	return (await writable(path.join(musicRoot, UPLOADS))) ? UPLOADS : null;
}

/** What can be uploaded, in bytes. */
export const uploadRoom = (base: UploadBase) => roomIn(path.join(musicRoot!, base), KEEP_FREE);

/** The folders to upload into, relative to `base`: `Rock/Queen`, at most three deep. */
export async function uploadFolders(base: UploadBase): Promise<string[]> {
	const root = path.join(musicRoot!, base);
	const found: string[] = [];
	async function walk(dir: string, depth: number) {
		const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
		for (const e of entries) {
			if (!e.isDirectory() || e.name.startsWith('.')) continue;
			found.push(path.relative(root, path.join(dir, e.name)));
			if (depth < 3) await walk(path.join(dir, e.name), depth + 1);
		}
	}
	await walk(root, 1);
	return found.sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
}

/** «Crear carpeta»: its path relative to `base`, or null if the name is not valid. */
export async function makeUploadFolder(base: UploadBase, parent: string, name: string) {
	const rel = newFolder(parent, name);
	if (!rel) return null;
	await mkdir(path.join(musicRoot!, base, rel), { recursive: true });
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

const servers = new Map<UploadBase, Server>();

/** The tus server, made on first use. */
export function uploadServer(base: UploadBase) {
	let server = servers.get(base);
	if (!server) {
		// From when only Subidas was writable: its pieces, in no one's hands now.
		if (!base)
			void rm(path.join(musicRoot!, UPLOADS, PARTIALS), { recursive: true, force: true }).catch(
				(error) => log.warn('música', 'No se pudieron borrar los trozos de antes', { error })
			);
		server = makeUploadServer({
			path: UPLOAD_PATH,
			root: musicRoot!,
			partials: path.join(musicRoot!, base, PARTIALS),
			maxFile: MAX_FILE,
			keepFree: KEEP_FREE,
			target: (metadata) => uploadTarget(metadata, base),
			notThese: 'No es un archivo de música',
			async stored(relative, size) {
				settledUploads.add(relative);
				scanSoon();
				// The song is there all the same; without this, it cannot be deleted from the app.
				await rememberUpload(relative, size).catch((error) =>
					log.warn('música', `No se pudo apuntar que se subió ${relative}`, { error })
				);
			}
		});
		servers.set(base, server);
	}
	return server;
}
