import { randomUUID } from 'node:crypto';
import {
	CopyObjectCommand,
	DeleteObjectsCommand,
	HeadObjectCommand,
	S3Client
} from '@aws-sdk/client-s3';
import { S3Store } from '@tus/s3-store';
import { Server, type Upload } from '@tus/server';
import { BUN_NEEDED, bunKeepsUploads } from 'comun/server/bun-uploads.ts';
import { cleanRelative } from 'comun/upload-names.ts';
import { audioType, pictureType } from '../own-music-files.ts';
import { listAll } from './own-music-read.ts';
import { anyFolderOf, type Bucket } from './storage-bucket.ts';

/**
 * Música → Subir into the family's own bucket (#786), through Seilide: with tus (https://tus.io),
 * the open protocol for resumable uploads, as the house's Subir, and its official store for S3
 * (https://github.com/tus/tus-node-server/tree/main/packages/s3-store), so the bucket needs no
 * CORS. Each piece goes on to the bucket as it comes: nothing is kept in Seilide.
 *
 * Each upload is made apart, in `.seilide-subidas/` in the music's folder (the index does not look
 * there), under a name of its own, and copied to its place when complete: what is half done never
 * shows as music nor touches a file already there, and what is left from one begun and forgotten is
 * known to be ours to delete. Apart from the app (no database, no env), to be tried against a real S3.
 */

export const OWN_UPLOAD_PATH = '/api/music/own/subir';
/** S3's own limit to copy an object in one go is 5 GB. */
const MAX_FILE = 4 * 1024 ** 3;
/** Every part the same, as R2 asks: what the browser sends each time (upload-list.svelte.ts). */
const PART = 8 * 1024 * 1024;
const STAGING = '.seilide-subidas/';
/** One begun and left: its pieces go after a week (as R2 does with its own part of them). */
const EXPIRE_MS = 7 * 24 * 3600_000;
const CLEAN_EVERY_MS = 3600_000;
/** S3's longest key. */
const MAX_KEY_BYTES = 1024;
/** Said in the object: only what was uploaded from here may be renamed or deleted here (#786). */
export const UPLOADED_MARK = { 'subido-con': 'seilide' };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Where a file goes in the bucket: the folder as it is there, or a new one, and the file's own path
 * inside, cleaned. Null, neither an audio nor a picture, or not a place.
 */
export function uploadKey(b: Pick<Bucket, 'prefix'>, metadata: Upload['metadata']) {
	const folder = anyFolderOf(metadata?.folder ?? '');
	const inside = cleanRelative(metadata?.path ?? '');
	if (folder === null || !inside || !(audioType(inside) || pictureType(inside))) return null;
	// As most write it: a Mac's «é» is two characters, another name for S3.
	const key = `${b.prefix}${folder}${inside.normalize('NFC')}`;
	return Buffer.byteLength(key) <= MAX_KEY_BYTES ? key : null;
}

const statusOf = (err: unknown) =>
	(err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;

/** What an upload is told when refused: tus answers the request with it. */
const refuse = (status_code: number, body: string) => ({ status_code, body });

/** `Canción.flac`, taken: `Canción (2).flac`. */
async function freeKey(key: string, taken: (key: string) => Promise<boolean>) {
	const dot = key.lastIndexOf('.');
	for (let n = 2; ; n++) {
		const next = `${key.slice(0, dot)} (${n})${key.slice(dot)}`;
		if (!(await taken(next))) return next;
	}
}

/** A bucket's uploads; `stored`, each file complete and in its place. */
export function makeBucketUploads(b: Bucket, stored: (key: string) => void) {
	if (!bunKeepsUploads)
		console.error(`[tu música] Bun ${Bun.version} daña lo que se sube: hace falta ${BUN_NEEDED}`);
	const config = {
		endpoint: b.endpoint,
		region: b.region,
		forcePathStyle: !new URL(b.endpoint).hostname.endsWith('amazonaws.com'),
		credentials: { accessKeyId: b.accessKeyId, secretAccessKey: b.secretAccessKey },
		// Not every S3 takes the checksums the SDK adds by default.
		requestChecksumCalculation: 'WHEN_REQUIRED' as const,
		responseChecksumValidation: 'WHEN_REQUIRED' as const,
		// Long: a copy of gigabytes answers when it is done.
		requestHandler: { requestTimeout: 10 * 60_000, connectionTimeout: 10_000 }
	};
	const s3 = new S3Client(config);
	const staging = `${b.prefix}${STAGING}`;
	const store = new S3Store({
		partSize: PART,
		minPartSize: PART,
		// R2 has no tags.
		useTags: false,
		s3ClientConfig: { ...config, bucket: b.bucket }
	});

	/** An object's size; null, not there. */
	async function sizeOf(key: string) {
		try {
			const head = await s3.send(new HeadObjectCommand({ Bucket: b.bucket, Key: key }));
			return head.ContentLength ?? 0;
		} catch (err) {
			if (statusOf(err) === 404) return null;
			throw err;
		}
	}

	/** An upload's own objects, gone. */
	const forget = (id: string) =>
		s3.send(
			new DeleteObjectsCommand({
				Bucket: b.bucket,
				Delete: { Objects: [id, `${id}.info`, `${id}.part`].map((Key) => ({ Key })) }
			})
		);

	/** With its parts too; those already gone (the bucket drops them by itself), only the rest. */
	const drop = (id: string) => store.remove(id).catch(() => forget(id));

	/** Complete: to its place. False, it was not really there: to be sent again. */
	async function settle(id: string) {
		const size = await sizeOf(id);
		if (size === null) {
			await drop(id);
			return false;
		}
		const { metadata } = await store.getUpload(id);
		let key = uploadKey(b, metadata);
		if (!key) throw new Error('La subida no dice dónde va');
		const there = await sizeOf(key);
		// Uploaded twice at once: the same, once; another with its name, both.
		if (there !== size) {
			if (there !== null) key = await freeKey(key, async (k) => (await sizeOf(k)) !== null);
			await s3.send(
				new CopyObjectCommand({
					Bucket: b.bucket,
					Key: key,
					CopySource: `${b.bucket}/${id.split('/').map(encodeURIComponent).join('/')}`,
					MetadataDirective: 'REPLACE',
					Metadata: UPLOADED_MARK,
					ContentType: (audioType(key) ?? pictureType(key))?.split(';')[0]
				})
			);
		}
		await forget(id);
		stored(key);
		return true;
	}
	/** One at a time each: asked for again (the answer was lost), the one going. */
	const settling = new Map<string, Promise<boolean>>();
	function settleOnce(id: string) {
		let going = settling.get(id);
		if (!going) {
			going = settle(id).finally(() => settling.delete(id));
			settling.set(id, going);
		}
		return going;
	}

	/** What was begun and left more than a week ago. */
	async function clean(before = Date.now() - EXPIRE_MS) {
		const old = await listAll(s3, { ...b, prefix: staging }, before);
		const ids = new Set(old.map((o) => o.key.replace(/\.(info|part)$/, '')));
		for (const id of ids) if (UUID.test(id.slice(staging.length))) await drop(id);
	}
	let lastClean = 0;

	const idOf = (last: string | undefined) =>
		last && UUID.test(last) ? `${staging}${last}` : undefined;

	const server = new Server({
		path: OWN_UPLOAD_PATH,
		datastore: store,
		maxSize: MAX_FILE,
		namingFunction: () => `${staging}${randomUUID()}`,
		// Relative (behind a proxy), and only its own name: never a key of the bucket.
		generateUrl: (_req, { path, id }) => `${path}/${id.slice(staging.length)}`,
		getFileIdFromRequest: (_req, last) => idOf(last),
		async onUploadCreate(_req, upload) {
			if (!bunKeepsUploads) throw refuse(400, `Bun ${Bun.version} daña lo que se sube`);
			if (Date.now() - lastClean > CLEAN_EVERY_MS) {
				lastClean = Date.now();
				void clean().catch((err) =>
					console.warn('[tu música] No se pudieron limpiar subidas', String(err))
				);
			}
			if (!upload.size) throw refuse(400, 'Está vacío');
			const key = uploadKey(b, upload.metadata);
			if (!key) throw refuse(415, 'No es música');
			if ((await sizeOf(key)) !== null) throw refuse(409, 'Ya está');
			return {};
		},
		async onUploadFinish(_req, upload) {
			if (!(await settleOnce(upload.id))) throw refuse(500, 'No se pudo guardar');
			return {};
		},
		async onResponseError(_req, err) {
			if ('status_code' in err) return undefined;
			const status = statusOf(err);
			console.warn('[tu música] Falla una subida', { status, error: String(err) });
			return status === 401 || status === 403
				? refuse(503, 'Las claves del bucket no dejan escribir')
				: refuse(500, 'No se pudo subir');
		}
	});

	/** Each request of the protocol, as it comes. */
	async function handle(request: Request) {
		const res = await server.handleWeb(request);
		// Every byte sent, by the store's word, which says so too of what the bucket no longer has:
		// finished here (the copy failed, or a restart), or begun again.
		const length = res.headers.get('Upload-Length');
		if (request.method !== 'HEAD' || !length || res.headers.get('Upload-Offset') !== length)
			return res;
		const id = idOf(new URL(request.url).pathname.split('/').at(-1));
		if (!id) return res;
		try {
			return (await settleOnce(id)) ? res : new Response(null, { status: 404 });
		} catch (err) {
			console.warn('[tu música] No se pudo guardar una subida', String(err));
			return new Response(null, { status: 500 });
		}
	}

	return { handle, clean };
}
