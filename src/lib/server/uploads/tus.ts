import { access, constants, mkdir, rename, rm, stat, statfs } from 'node:fs/promises';
import path from 'node:path';
import { FileStore } from '@tus/file-store';
import { Server, type Upload } from '@tus/server';
import { BUN_NEEDED, bunKeepsUploads } from 'comun/server/bun-uploads.ts';
import { log } from '#lib/server/log.ts';

/**
 * What the browser sends into one of the house's folders: Música → Subir (#776) and Series →
 * Subir (#785), at home only (the tunnel lets through only /rest and /api/v1, deploy/Caddyfile).
 * With tus (https://tus.io), the open protocol for resumable uploads, and its server
 * (https://github.com/tus/tus-node-server): in pieces under BODY_SIZE_LIMIT, and a cut one goes on
 * from where it was.
 */

/** One begun and left: its pieces go after a week. */
const EXPIRE_MS = 7 * 24 * 3600_000;
const CLEAN_EVERY_MS = 3600_000;

export interface UploadPlace {
	/** Where the page sends them: its route hands each request to `server`. */
	path: string;
	/** The folder they end up in, or inside it. */
	root: string;
	/** Their pieces until complete: on the same disk, so a finished one is moved, not copied. */
	partials: string;
	maxFile: number;
	/** Left free on the disk, whatever is uploaded: a full disk broke an update on salon. */
	keepFree: number;
	/** Where it goes inside `root`, from what the page says of it; null if it is not of these. */
	target: (metadata: Upload['metadata']) => string | null | Promise<string | null>;
	/** Already there in some other way than its file. */
	taken?: (metadata: Upload['metadata']) => Promise<boolean>;
	/** Why `target` said no. */
	notThese: string;
	/** Complete and in its place, relative to `root`; waited for before saying it is done. */
	stored: (relative: string, size: number) => void | Promise<void>;
}

/** Between one piece and the next, less than this. */
const PIECE_MS = 30_000;
let lastPieceAt = 0;

/** Something is being uploaded now, anywhere in the house (for restart.ts). */
export const uploadingNow = () => Date.now() - lastPieceAt < PIECE_MS;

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

export async function writable(folder: string) {
	try {
		await access(folder, constants.W_OK);
		return true;
	} catch {
		return false;
	}
}

/** Bytes that can be uploaded: the disk's free ones, less what is always left free. */
export async function roomIn(folder: string, keepFree: number) {
	const s = await statfs(folder);
	return Math.max(0, s.bavail * s.bsize - keepFree);
}

/** What an upload is told when refused: tus answers the request with it. */
const refuse = (status_code: number, body: string) => ({ status_code, body });

export function makeUploadServer(place: UploadPlace) {
	if (!bunKeepsUploads)
		log.error('subidas', `Bun ${Bun.version} daña lo que se sube: hace falta ${BUN_NEEDED}`);
	let lastClean = 0;
	const server: Server = new Server({
		path: place.path,
		// Behind Caddy: the browser goes on at the same address it began at.
		relativeLocation: true,
		datastore: new FileStore({
			directory: place.partials,
			expirationPeriodInMilliseconds: EXPIRE_MS
		}),
		maxSize: place.maxFile,
		async onIncomingRequest(req) {
			if (req.method === 'POST' || req.method === 'PATCH') lastPieceAt = Date.now();
		},
		async onUploadCreate(_req, upload) {
			if (Date.now() - lastClean > CLEAN_EVERY_MS) {
				lastClean = Date.now();
				void server
					.cleanUpExpiredUploads()
					.catch((error) => log.warn('subidas', 'No se pudieron limpiar subidas', { error }));
			}
			if (!bunKeepsUploads) throw refuse(400, `Bun ${Bun.version} daña lo que se sube`);
			const target = await place.target(upload.metadata);
			if (!target) throw refuse(415, place.notThese);
			if ((await exists(path.join(place.root, target))) || (await place.taken?.(upload.metadata)))
				throw refuse(409, 'Ya está');
			if ((upload.size ?? 0) > (await roomIn(path.dirname(place.partials), place.keepFree)))
				throw refuse(507, 'No cabe en el disco');
			return {};
		},
		async onUploadFinish(_req, upload) {
			const target = (await place.target(upload.metadata))!;
			let file = path.join(place.root, target);
			await mkdir(path.dirname(file), { recursive: true });
			// Uploaded twice at once: the second keeps both.
			if (await exists(file)) file = await freeName(file);
			await rename(upload.storage!.path, file);
			// The store's notes about it, beside where its pieces were.
			await rm(`${upload.storage!.path}.json`, { force: true });
			await place.stored(path.relative(place.root, file), upload.size ?? 0);
			lastPieceAt = 0;
			return {};
		}
	});
	return server;
}
