import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, notInArray, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { episode, series } from '#lib/server/db/schema.ts';
import { probeDuration } from './ffmpeg.ts';
import { mediaRoot } from './paths.ts';
import { wakeWorker } from './worker.ts';
import { log } from '#lib/server/log.ts';
import { looksUnmounted } from '#lib/scan-safety.ts';
import { cleanTitle, noiseSegments, parseEpisode, VIDEO_EXTENSIONS } from '#lib/episode-names.ts';

export { noiseSegments, parseEpisode, VIDEO_EXTENSIONS };

async function walk(dir: string): Promise<string[]> {
	const entries = await readdir(dir, { withFileTypes: true });
	const files: string[] = [];
	for (const entry of entries) {
		if (entry.name.startsWith('.')) continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) files.push(...(await walk(full)));
		else if (VIDEO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) files.push(full);
	}
	return files;
}

export interface ScanResult {
	series: number;
	added: number;
	changed: number;
	missing: number;
	/** Modified less than a minute ago (probably still being copied); picked up by a later scan. */
	waiting: number;
	/** So few files were found that MEDIA_DIR looks unmounted: none was marked missing. */
	unmounted?: boolean;
}

const SETTLE_MS = 60_000;

/**
 * Whole already, though just written: uploaded from the browser (#785, series-upload.ts), which
 * moves them here once complete. Relative to MEDIA_DIR.
 */
export const settledEpisodes = new Set<string>();

let scanning: Promise<ScanResult> | null = null;

/** Scans MEDIA_DIR. Concurrent calls share the same run. */
export function scanLibrary() {
	scanning ??= runScan().finally(() => (scanning = null));
	return scanning;
}

async function runScan(): Promise<ScanResult> {
	const result: ScanResult = { series: 0, added: 0, changed: 0, missing: 0, waiting: 0 };
	const seen: string[] = [];

	const folders = (await readdir(mediaRoot, { withFileTypes: true }))
		.filter((e) => e.isDirectory() && !e.name.startsWith('.'))
		.map((e) => e.name)
		.sort((a, b) => a.localeCompare(b));

	for (const folder of folders) {
		const files = (await walk(path.join(mediaRoot, folder))).sort((a, b) =>
			a.localeCompare(b, undefined, { numeric: true })
		);
		if (files.length === 0) continue;
		result.series++;

		const [s] = await db
			.insert(series)
			.values({ folder, title: cleanTitle(folder) })
			.onConflictDoUpdate({ target: series.folder, set: { folder } })
			.returning({ id: series.id });

		const known = await db
			.select({
				id: episode.id,
				sourcePath: episode.sourcePath,
				size: episode.sourceSize,
				mtime: episode.sourceMtime,
				season: episode.season,
				number: episode.number,
				manualNumbering: episode.manualNumbering,
				durationSec: episode.durationSec
			})
			.from(episode)
			.where(eq(episode.seriesId, s.id));
		const byPath = new Map(known.map((e) => [e.sourcePath, e]));

		// Originals deleted after converting still count, so titles and numbering stay consistent.
		const relativeFiles = files.map((f) => path.relative(mediaRoot, f));
		const noise = noiseSegments([...new Set([...relativeFiles, ...byPath.keys()])]);
		const lastNumber = new Map<number, number>();
		for (const e of known)
			lastNumber.set(e.season, Math.max(e.number, lastNumber.get(e.season) ?? 0));

		for (const [i, file] of files.entries()) {
			const relative = relativeFiles[i];
			seen.push(relative);
			const info = await stat(file);
			const uploaded = settledEpisodes.delete(relative);
			if (!uploaded && Date.now() - info.mtime.getTime() < SETTLE_MS) {
				result.waiting++;
				continue;
			}

			const existing = byPath.get(relative);
			const parsed = parseEpisode(path.relative(path.join(mediaRoot, folder), file), noise);
			// Files without a number keep the one they got; new ones continue after the last.
			const number =
				parsed.number ??
				(existing && existing.season === parsed.season
					? existing.number
					: (lastNumber.get(parsed.season) ?? 0) + 1);
			if (!existing?.manualNumbering)
				lastNumber.set(parsed.season, Math.max(number, lastNumber.get(parsed.season) ?? 0));

			// Naming is always re-derived so parser improvements apply to existing episodes too,
			// except a season and number set by hand.
			const naming = {
				...(existing?.manualNumbering ? {} : { season: parsed.season, number }),
				title: parsed.title,
				missing: false,
				sourceRemoved: false
			};

			const changed =
				existing &&
				(existing.size !== info.size || existing.mtime.getTime() !== info.mtime.getTime());
			// Known before converting, to estimate how long the queue takes.
			const durationSec =
				!existing || changed || existing.durationSec === null
					? await probeDuration(file).catch(() => null)
					: existing.durationSec;

			if (!existing) {
				await db.insert(episode).values({
					...naming,
					season: parsed.season,
					number,
					seriesId: s.id,
					sourcePath: relative,
					sourceSize: info.size,
					sourceMtime: info.mtime,
					durationSec
				});
				result.added++;
			} else if (changed) {
				await db
					.update(episode)
					.set({
						...naming,
						sourceSize: info.size,
						sourceMtime: info.mtime,
						durationSec,
						status: 'pending',
						progress: 0,
						error: null
					})
					.where(eq(episode.id, existing.id));
				result.changed++;
			} else {
				await db
					.update(episode)
					.set({ ...naming, durationSec })
					.where(eq(episode.id, existing.id));
			}
		}
	}

	// The originals still expected in MEDIA_DIR (those deleted after converting are not).
	const expected = and(eq(episode.missing, false), eq(episode.sourceRemoved, false));
	const [known] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(episode)
		.where(expected);
	if (looksUnmounted(seen.length, known?.count ?? 0)) {
		result.unmounted = true;
		log.warn(
			'scan',
			`Solo ${seen.length} de ${known?.count} ficheros: ¿carpeta de medios sin montar? No se marca nada como desaparecido`
		);
	} else {
		const gone = await db
			.update(episode)
			.set({ missing: true })
			.where(and(expected, seen.length ? notInArray(episode.sourcePath, seen) : sql`true`))
			.returning({ id: episode.id });
		result.missing = gone.length;
	}

	wakeWorker();
	log.info(
		'scan',
		`Escaneo: ${result.added} nuevos, ${result.changed} cambiados, ${result.missing} desaparecidos, ${result.waiting} copiándose`,
		{ ...result }
	);
	return result;
}
