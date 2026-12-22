import { eq } from 'drizzle-orm';
import { asFamily } from './family.ts';
import { musicSource, ownTrack } from './db/schema.ts';
import { bucketOf, indexMusic, testSource } from './own-music.ts';
import { makeBucketUploads } from './own-music-upload.ts';

/** Música → Subir (#786): each family's bucket (own-music-upload.ts), and its reading afterwards. */

/** The last file, this long ago: the bucket is read. Longer than a song usually takes to arrive. */
const QUIET_MS = 20_000;
/** While they keep coming, at least this often: a whole collection takes hours. */
const AT_LEAST_EVERY_MS = 10 * 60_000;

const waiting = new Map<string, { since: number; timer: ReturnType<typeof setTimeout> }>();

/** Once what is being uploaded stops; one reading already going did not see it all: after it. */
function indexSoon(familyId: string) {
	const before = waiting.get(familyId);
	clearTimeout(before?.timer);
	const since = before?.since ?? Date.now();
	const wait = Math.max(0, Math.min(QUIET_MS, since + AT_LEAST_EVERY_MS - Date.now()));
	const timer = setTimeout(async () => {
		waiting.delete(familyId);
		const read = await indexMusic(familyId).catch((err) => {
			console.warn('[tu música] No se pudo leer lo subido', { familyId, error: String(err) });
			return true;
		});
		if (!read) indexSoon(familyId);
	}, wait);
	timer.unref();
	waiting.set(familyId, { since, timer });
}

const servers = new Map<string, { of: string; uploads: ReturnType<typeof makeBucketUploads> }>();

/** One request of an upload; null, the family has no bucket. */
export async function handleUpload(familyId: string, request: Request) {
	const b = await bucketOf(familyId);
	if (!b) return null;
	const of = JSON.stringify(b);
	let server = servers.get(familyId);
	if (server?.of !== of) {
		server = { of, uploads: makeBucketUploads(b, () => indexSoon(familyId)) };
		servers.set(familyId, server);
	}
	// More is coming: the reading waits for it.
	if (request.method === 'PATCH' && waiting.has(familyId)) indexSoon(familyId);
	return server.uploads.handle(request);
}

/** Its folders with music, as they were read, for «Subir a»: relative to the music's folder. */
export async function ownFolders(familyId: string) {
	const b = await bucketOf(familyId);
	if (!b) return [];
	const rows = await asFamily(familyId, (tx) => tx.select({ key: ownTrack.key }).from(ownTrack));
	const folders = new Set<string>();
	for (const { key } of rows) {
		const parts = key.slice(b.prefix.length).split('/').slice(0, -1);
		for (let n = 1; n <= parts.length; n++) folders.add(parts.slice(0, n).join('/'));
	}
	return [...folders].sort((x, y) => x.localeCompare(y, 'es', { numeric: true }));
}

/** «Comprobar otra vez»: the same keys, with more permission given in the provider's panel. */
export async function tryWriting(familyId: string) {
	const b = await bucketOf(familyId);
	if (!b) return { problem: 'No hay almacenamiento' };
	const tried = await testSource(b);
	if ('problem' in tried) return tried;
	await asFamily(familyId, (tx) =>
		tx
			.update(musicSource)
			.set({ canWrite: tried.canWrite })
			.where(eq(musicSource.familyId, familyId))
	);
	return tried;
}
