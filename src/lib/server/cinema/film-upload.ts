import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { Server, Upload } from '@tus/server';
import { filmFile } from '#lib/film-names.ts';
import { isVideoName } from '#lib/episode-names.ts';
import { extensionOf } from '#lib/music-files.ts';
import { scanFilms } from '#lib/server/library/nightly.ts';
import { cinemaRoot } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';
import { makeUploadServer, roomIn, writable } from '#lib/server/uploads/tus.ts';
import { INBOX } from './inbox-plan.ts';
import { settledFilms } from './scan.ts';

/**
 * Cine → Subir (#785): films from the browser, at home only, with tus (uploads/tus.ts). Kept as
 * `Título (año).mkv`, as confirmed in the page. As they are, straight into Cine; or, just ripped
 * from a disc, into its inbox (inbox.ts), which makes them smaller while nobody uses the salon.
 */

export const FILM_UPLOAD_PATH = '/api/cine/subir';
/** In the inbox: neither the scan nor Kodi's listing (deploy/Caddyfile) show it. */
const partials = cinemaRoot && path.join(cinemaRoot, INBOX, '.parciales');

/** Always free: the inbox keeps the original and the new one at once. */
const KEEP_FREE = 20 * 1024 ** 3;
const MAX_FILE = 100 * 1024 ** 3;

export const filmsWritable = async () => cinemaRoot !== null && (await writable(cinemaRoot));
export const filmRoom = async () => (cinemaRoot ? roomIn(cinemaRoot, KEEP_FREE) : 0);

function fileOf(metadata: Upload['metadata']) {
	const name = metadata?.nombre ?? '';
	if (!isVideoName(name)) return null;
	return filmFile(metadata?.titulo ?? '', metadata?.anio ? Number(metadata.anio) : null, name);
}

/** Only an mkv is made smaller: the inbox moves the rest as they are. */
const toInbox = (metadata: Upload['metadata']) =>
	metadata?.reducir === 'si' && extensionOf(metadata.nombre ?? '') === '.mkv';

function target(metadata: Upload['metadata']) {
	const file = fileOf(metadata);
	return file && (toInbox(metadata) ? `${INBOX}/${file}` : file);
}

/** In Cine or waiting in its inbox, whichever of the two it is sent to. */
async function taken(metadata: Upload['metadata']) {
	const file = fileOf(metadata)!;
	for (const there of [file, path.join(INBOX, file)])
		if (
			await stat(path.join(cinemaRoot!, there)).then(
				() => true,
				() => false
			)
		)
			return true;
	return false;
}

let scanTimer: ReturnType<typeof setTimeout> | undefined;

/** Into Cine in seconds. Twice if a scan was already running, which may not have seen it. */
function scanSoon() {
	scanTimer ??= setTimeout(async () => {
		scanTimer = undefined;
		try {
			await scanFilms();
			if (settledFilms.size) await scanFilms();
		} catch (error) {
			log.error('cine', 'Falló el escaneo tras subir películas', { error });
		}
	}, 3000);
}

let server: Server | null = null;

/** The tus server, made on first use: only with a films folder. */
export function filmUploadServer() {
	if (server || !cinemaRoot || !partials) return server;
	server = makeUploadServer({
		path: FILM_UPLOAD_PATH,
		root: cinemaRoot,
		partials,
		maxFile: MAX_FILE,
		keepFree: KEEP_FREE,
		target,
		taken,
		notThese: 'No es una película',
		stored(relative) {
			// The inbox looks at its folder on its own.
			if (relative.startsWith(`${INBOX}/`)) return;
			settledFilms.add(relative);
			scanSoon();
		}
	});
	return server;
}
