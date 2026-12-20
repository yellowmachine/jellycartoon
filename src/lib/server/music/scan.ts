import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, notInArray } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { track } from '#lib/server/db/schema.ts';
import { musicRoot } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';
import { wakeMusicCatalog } from './catalog.ts';
import { musicProgress } from './status.ts';
import { fileTitle, isMusicFile, isOpus } from './tags.ts';
import { forgetLyrics } from './lyrics.ts';

/** Modified less than a minute ago: probably still being copied. */
const SETTLE_MS = 60_000;

/**
 * Uploaded from Música → Subir (#776), whole: no need to wait for them to settle. Taken by the
 * next scan that sees them.
 */
export const settledUploads = new Set<string>();

export interface MusicScanResult {
	added: number;
	changed: number;
	missing: number;
	waiting: number;
}

/**
 * FLAC, Opus and MP3 files: CD rips, Opus saved with album tags, and audios on their own
 * (downloads, podcasts, talks), seen only in Música → Carpetas.
 */
async function walk(dir: string, files: string[]) {
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		if (entry.name.startsWith('.')) continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) await walk(full, files);
		else if (isMusicFile(entry.name)) {
			files.push(path.relative(musicRoot!, full));
			musicProgress.found = files.length;
		}
	}
}

let scanning: Promise<MusicScanResult> | null = null;

/** Scans MUSIC_DIR; the tags are read afterwards, in the background. Concurrent calls share it. */
export function scanMusic() {
	scanning ??= runScan()
		.then((result) => {
			Object.assign(musicProgress, { lastScan: { at: Date.now(), ...result }, lastError: null });
			return result;
		})
		.catch((error) => {
			musicProgress.lastError = error instanceof Error ? error.message : String(error);
			log.error('música', 'No se pudo escanear la carpeta de música', { error });
			throw error;
		})
		.finally(() => {
			scanning = null;
			if (musicProgress.phase === 'scanning') musicProgress.phase = 'idle';
		});
	return scanning;
}

async function runScan(): Promise<MusicScanResult> {
	const result: MusicScanResult = { added: 0, changed: 0, missing: 0, waiting: 0 };
	Object.assign(musicProgress, { phase: 'scanning', found: 0 });
	const files: string[] = [];
	await walk(musicRoot!, files);

	const known = new Map(
		(
			await db
				.select({ id: track.id, path: track.path, size: track.size, mtime: track.mtime })
				.from(track)
		).map((t) => [t.path, t])
	);
	const seen: string[] = [];
	// Set aside before for having no album (or being a download): now they are read again, to be
	// audios on their own, in Carpetas.
	await db.update(track).set({ status: 'pending', error: null }).where(eq(track.status, 'ignored'));

	for (const file of files) {
		const info = await stat(path.join(musicRoot!, file));
		const existing = known.get(file);
		const uploaded = settledUploads.delete(file);
		if (!existing && !uploaded && Date.now() - info.mtime.getTime() < SETTLE_MS) {
			result.waiting++;
			continue;
		}
		seen.push(file);
		const fileFields = { size: info.size, mtime: info.mtime, missing: false };
		// An Opus file is its own copy for mobile data.
		const opus = isOpus(file) ? ('ready' as const) : ('pending' as const);
		if (!existing) {
			await db.insert(track).values({ path: file, title: fileTitle(file), opus, ...fileFields });
			result.added++;
		} else if (existing.size !== info.size || existing.mtime.getTime() !== info.mtime.getTime()) {
			// Retagged or replaced: its tags are read again, its Opus made again, its lyrics looked for again.
			await db
				.update(track)
				.set({ ...fileFields, status: 'pending', error: null, opus, opusError: null })
				.where(eq(track.id, existing.id));
			await forgetLyrics(existing.id);
			result.changed++;
		} else {
			await db.update(track).set({ missing: false }).where(eq(track.id, existing.id));
		}
	}

	const gone = await db
		.update(track)
		.set({ missing: true })
		.where(and(eq(track.missing, false), seen.length ? notInArray(track.path, seen) : undefined))
		.returning({ id: track.id });
	result.missing = gone.length;

	log.info(
		'música',
		`Escaneo de música: ${result.added} nuevas, ${result.changed} cambiadas, ${result.missing} desaparecidas, ${result.waiting} copiándose`,
		{ ...result }
	);
	void wakeMusicCatalog();
	return result;
}
