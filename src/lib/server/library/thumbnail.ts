import { readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { log } from '#lib/server/log.ts';
import { cropBlackBorders, probe, thumbnail } from './ffmpeg.ts';
import { dataRoot, hlsDir, thumbFile } from './paths.ts';

/**
 * A new thumbnail from the frame at `atSec`, for when the one taken while converting is black or a
 * spoiler. Taken from the converted video: the original may have been deleted (DELETE_SOURCES).
 */
export async function takeThumbnail(episodeId: number, atSec: number) {
	const input = path.join(hlsDir(episodeId), 'master.m3u8');
	const output = thumbFile(episodeId);
	// Written aside and then renamed, so the page never gets half an image.
	const partial = output.replace(/\.jpg$/, '.part.jpg');
	try {
		// Not the worker's: it must not freeze when the queue is paused.
		const info = await probe(input, undefined, false);
		await thumbnail(input, partial, info, atSec, { fromStart: true, pausable: false });
		await cropThumbnail(partial);
		await rename(partial, output);
	} finally {
		await rm(partial, { force: true });
	}
}

/**
 * Without the black bars a 4:3 episode brings inside 16:9 (or a letterbox): the card of the TV view
 * fills with the picture instead of half of it black. As it was if it has none, or if cropping
 * fails: a thumbnail with bars is better than none.
 */
export async function cropThumbnail(file: string) {
	const cropped = file.replace(/\.jpg$/, '.crop.jpg');
	try {
		if (await cropBlackBorders(file, cropped)) await rename(cropped, file);
	} catch (error) {
		log.warn('miniaturas', 'No se pudieron quitar las bandas negras', { file, error });
	} finally {
		await rm(cropped, { force: true });
	}
}

/** Left in the thumbnails' folder once those taken before had their bars cropped. */
const CROPPED_MARK = path.join(dataRoot, 'thumb', '.sin-bandas');

/**
 * The thumbnails taken before thumbnails were cropped, once, in the background and one after
 * another: a few hundred milliseconds each. A restart halfway goes over them again, which leaves
 * the cropped ones as they are.
 */
export async function cropOldThumbnails() {
	if (await stat(CROPPED_MARK).catch(() => null)) return;
	const folder = path.dirname(CROPPED_MARK);
	const files = (await readdir(folder).catch(() => [])).filter((f) => /^\d+\.jpg$/.test(f));
	for (const file of files) await cropThumbnail(path.join(folder, file));
	await writeFile(CROPPED_MARK, '').catch(() => {});
	if (files.length)
		await log.info('miniaturas', 'Quitadas las bandas negras de las miniaturas', {
			count: files.length
		});
}
