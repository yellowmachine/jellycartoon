import path from 'node:path';
import type { Server, Upload } from '@tus/server';
import { and, eq, or, sql } from 'drizzle-orm';
import { episodeFile, isVideoName, seriesFolder } from '#lib/episode-upload.ts';
import { db } from '#lib/server/db/index.ts';
import { episode, series } from '#lib/server/db/schema.ts';
import { log } from '#lib/server/log.ts';
import { makeUploadServer, roomIn, writable } from '#lib/server/uploads/tus.ts';
import { scanSeries } from './nightly.ts';
import { mediaRoot, videoEnabled } from './paths.ts';
import { settledEpisodes } from './scan.ts';

/**
 * Series → Subir (#785): episodes from the browser, at home only, with tus (uploads/tus.ts). Each
 * one says its series, season and number, seen in the page before sending it, and is kept under a
 * name that says the same (episode-upload.ts): the scan reads it back and queues its conversion.
 */

export const SERIES_UPLOAD_PATH = '/api/series/subir';
/** The scan skips names with a dot. */
const partials = path.join(mediaRoot, '.parciales');

/** Always free: converting keeps the original and the new one at once. */
const KEEP_FREE = 20 * 1024 ** 3;
const MAX_FILE = 100 * 1024 ** 3;

export const seriesWritable = async () => videoEnabled && (await writable(mediaRoot));
export const seriesRoom = () => roomIn(mediaRoot, KEEP_FREE);

/** The series it is for: one there is, by its id or because the new one's name is its own. */
async function folderFor(metadata: Upload['metadata']) {
	if (metadata?.serie) {
		const id = Number(metadata.serie);
		if (!Number.isInteger(id)) return null;
		const [s] = await db.select({ folder: series.folder }).from(series).where(eq(series.id, id));
		return s?.folder ?? null;
	}
	const folder = seriesFolder(metadata?.nueva ?? '');
	if (!folder) return null;
	const [s] = await db
		.select({ folder: series.folder })
		.from(series)
		.where(
			or(
				sql`lower(${series.folder}) = lower(${folder})`,
				sql`lower(${series.title}) = lower(${folder})`
			)
		)
		.limit(1);
	return s?.folder ?? folder;
}

const planIn = (metadata: Upload['metadata']) => ({
	// '' would be 0.
	season: Number(metadata?.temporada || NaN),
	number: Number(metadata?.numero || NaN),
	title: metadata?.titulo ?? ''
});

async function target(metadata: Upload['metadata']) {
	const file = episodeFile(planIn(metadata), metadata?.nombre ?? '', metadata?.idioma ?? '');
	const folder = file && (await folderFor(metadata));
	return folder ? `${folder}/${file}` : null;
}

/**
 * That season and number is there already. In the database: its original is deleted once converted
 * (DELETE_SOURCES), and the same file again would be converted again.
 */
async function taken(metadata: Upload['metadata']) {
	const folder = await folderFor(metadata);
	const { season, number } = planIn(metadata);
	if (!folder) return false;
	const [there] = await db
		.select({ id: episode.id })
		.from(episode)
		.innerJoin(series, eq(series.id, episode.seriesId))
		.where(
			and(
				eq(series.folder, folder),
				eq(episode.season, season),
				eq(episode.number, number),
				eq(episode.missing, false)
			)
		)
		.limit(1);
	return Boolean(there);
}

let scanTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Into the queue a few seconds after the first one, without waiting for the rest: they convert
 * while the others arrive. Twice if a scan was already running, which may not have seen them.
 */
function scanSoon() {
	scanTimer ??= setTimeout(async () => {
		scanTimer = undefined;
		try {
			await scanSeries();
			if (settledEpisodes.size) await scanSeries();
		} catch (error) {
			log.error('scan', 'Falló el escaneo tras subir capítulos', { error });
		}
	}, 5000);
}

let server: Server | null = null;

/** The tus server, made on first use: only with a videos folder. */
export function seriesUploadServer() {
	if (server || !videoEnabled) return server;
	server = makeUploadServer({
		path: SERIES_UPLOAD_PATH,
		root: mediaRoot,
		partials,
		maxFile: MAX_FILE,
		keepFree: KEEP_FREE,
		target,
		taken,
		notThese: 'No es un capítulo',
		stored(relative) {
			// A loose subtitle goes in with its video.
			if (!isVideoName(relative)) return;
			settledEpisodes.add(relative);
			scanSoon();
		}
	});
	return server;
}
