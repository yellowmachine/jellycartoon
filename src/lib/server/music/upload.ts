import { access, constants, mkdir, readdir, rename, rm, stat, statfs } from 'node:fs/promises';
import path from 'node:path';
import { FileStore } from '@tus/file-store';
import { Server } from '@tus/server';
import { musicRoot } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';
import { cleanRelative, UPLOADS, uploadTarget } from './upload-paths.ts';
import { scanMusic, settledUploads } from './scan.ts';

/**
 * Música → Subir (#776): files or whole folders sent from the browser, at home only (the tunnel
 * lets through only /rest and /api/v1, deploy/Caddyfile). With tus (https://tus.io), the open
 * protocol for resumable uploads, and its server (https://github.com/tus/tus-node-server): in
 * pieces under BODY_SIZE_LIMIT, and a cut one goes on from where it was.
 *
 * Into `Subidas/` of the music folder, the only part of it mounted writable (compose.prod.yaml):
 * what was already there is never touched. The pieces wait in `Subidas/.parciales` (the scan skips
 * names with a dot), on the same disk, so a finished one is moved, not copied.
 */

export { UPLOADS };
export const UPLOAD_PATH = '/api/musica/subir';
export const uploadsRoot = musicRoot && path.join(musicRoot, UPLOADS);
const partialsDir = uploadsRoot && path.join(uploadsRoot, '.parciales');

/** Left free on the disk, whatever is uploaded: a full disk broke an update on salon. */
export const KEEP_FREE = 2 * 1024 ** 3;
/** One file: a long FLAC is a few hundred MB, a whole disc in one file about 1 GB. */
const MAX_FILE = 4 * 1024 ** 3;
/** One begun and left: its pieces go after a week. */
const EXPIRE_MS = 7 * 24 * 3600_000;
const CLEAN_EVERY_MS = 3600_000;

/** Whether Subidas can be written: mounted writable and the house's user its owner. */
export async function uploadsWritable() {
	if (!uploadsRoot) return false;
	try {
		await access(uploadsRoot, constants.W_OK);
		return true;
	} catch {
		return false;
	}
}

/** Free bytes on the music disk, what can be uploaded counting KEEP_FREE. */
export async function freeBytes() {
	if (!uploadsRoot) return 0;
	const s = await statfs(uploadsRoot);
	return s.bavail * s.bsize;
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

const exists = (file: string) =>
	stat(file).then(
		() => true,
		() => false
	);

/** `Canción.flac`, taken: `Canción (2).flac`. */
async function freeName(file: string) {
	const ext = path.extname(file);
	const base = file.slice(0, file.length - ext.length);
	for (let n = 2; ; n++) {
		const next = `${base} (${n})${ext}`;
		if (!(await exists(next))) return next;
	}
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

let lastClean = 0;

/** What an upload is told when refused: tus answers the request with it. */
const refuse = (status_code: number, body: string) => ({ status_code, body });

let server: Server | null = null;

/** The tus server, made on first use: only with a music folder. */
export function uploadServer() {
	if (server || !uploadsRoot || !partialsDir) return server;
	server = new Server({
		path: UPLOAD_PATH,
		// Behind Caddy: the browser goes on at the same address it began at.
		relativeLocation: true,
		datastore: new FileStore({
			directory: partialsDir,
			expirationPeriodInMilliseconds: EXPIRE_MS
		}),
		maxSize: MAX_FILE,
		async onUploadCreate(_req, upload) {
			if (Date.now() - lastClean > CLEAN_EVERY_MS) {
				lastClean = Date.now();
				void server
					?.cleanUpExpiredUploads()
					.catch((error) => log.warn('música', 'No se pudieron limpiar subidas', { error }));
			}
			const target = uploadTarget(upload.metadata);
			if (!target) throw refuse(415, 'No es un archivo de música');
			if (await exists(path.join(musicRoot!, target))) throw refuse(409, 'Ya está');
			if ((upload.size ?? 0) + KEEP_FREE > (await freeBytes()))
				throw refuse(507, 'No cabe en el disco');
			return {};
		},
		async onUploadFinish(_req, upload) {
			const target = uploadTarget(upload.metadata)!;
			let file = path.join(musicRoot!, target);
			await mkdir(path.dirname(file), { recursive: true });
			// Uploaded twice at once: the second keeps both.
			if (await exists(file)) file = await freeName(file);
			await rename(upload.storage!.path, file);
			// The store's notes about it, beside where its pieces were.
			await rm(`${upload.storage!.path}.json`, { force: true });
			settledUploads.add(path.relative(musicRoot!, file));
			scanSoon();
			return {};
		}
	});
	return server;
}
