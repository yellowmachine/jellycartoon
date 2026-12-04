import { access, mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { DELETE_SOURCES } from '$app/env/private';
import path from 'node:path';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { episode, series, worker } from '#lib/server/db/schema.ts';
import { subtitleIfWanted } from '#lib/server/auto-subtitles.ts';
import {
	assumeLanguage,
	languageLabel,
	normalizeLang,
	type SubtitleTrack
} from 'comun/languages.ts';
import {
	probe,
	setSuspended,
	textSubtitleStreams,
	thumbnail,
	toWebVtt,
	transcodeHls,
	type Probe
} from './ffmpeg.ts';
import { cropThumbnail } from './thumbnail.ts';
import { lightIfHeavy, lightNow, makeNextLight, resumeLight, stopLight } from './light.ts';
import { hlsDir, legacyVideoFile, removeEpisodeOutput, sourceFile, thumbFile } from './paths.ts';
import { removeSource, sidecarSubtitles } from './sources.ts';
import { log } from '#lib/server/log.ts';

export type WorkerState = (typeof worker.$inferSelect)['state'];

let started = false;
let state: WorkerState = 'running';
let wake: (() => void) | null = null;
/** The episode being converted, how to cancel it and how long it has been converting. */
let current: {
	id: number;
	abort: AbortController;
	durationSec: number | null;
	/** Converting time before the last pause. */
	activeMs: number;
	/** Null while paused. */
	runningSince: number | null;
} | null = null;

/** Seconds spent converting the current episode, not counting pauses. */
function activeSeconds() {
	if (!current) return 0;
	const running = current.runningSince === null ? 0 : Date.now() - current.runningSince;
	return (current.activeMs + running) / 1000;
}

/** Nudges the worker to look for pending episodes right away. */
export function wakeWorker() {
	wake?.();
}

export function workerStatus() {
	return {
		state,
		currentId: current?.id ?? null,
		currentDurationSec: current?.durationSec ?? null,
		currentElapsedSec: activeSeconds()
	};
}

async function setState(next: WorkerState) {
	state = next;
	await db
		.insert(worker)
		.values({ id: 1, state })
		.onConflictDoUpdate({ target: worker.id, set: { state } });
}

/** Takes pending episodes again; resumes a paused conversion where it was. */
export async function resumeWorker() {
	await setState('running');
	setSuspended(false);
	if (current && current.runningSince === null) current.runningSince = Date.now();
	wakeWorker();
}

/** Freezes the current conversion (keeps its progress) and starts nothing new. */
export async function pauseWorker() {
	if (state !== 'running') return;
	await setState('paused');
	setSuspended(true);
	if (current && current.runningSince !== null) {
		current.activeMs += Date.now() - current.runningSince;
		current.runningSince = null;
	}
}

/** Cancels the current conversion (back to the queue) and starts nothing new. */
export async function stopWorker() {
	await setState('stopped');
	current?.abort.abort();
	stopLight();
	setSuspended(false);
}

/** Converts the current episode again from scratch. */
export async function restartCurrent() {
	if (!current) return;
	await moveToFront(current.id);
	current.abort.abort();
}

/** Cancels the conversion in progress if it is one of these episodes (e.g. they were deleted). */
export function cancelEpisodes(ids: number[]) {
	if (current && ids.includes(current.id)) current.abort.abort();
	const light = lightNow();
	if (light && ids.includes(light.id)) stopLight();
}

/** The episode is converted next, after the current one. */
export async function moveToFront(id: number) {
	await db
		.update(episode)
		.set({ priority: sql`(select coalesce(max(${episode.priority}), 0) + 1 from ${episode})` })
		.where(and(eq(episode.id, id), sql`${episode.status} in ('pending', 'processing')`));
	wakeWorker();
}

/** Back to the queue: a failed or ignored episode. */
export async function retryEpisode(id: number) {
	await db
		.update(episode)
		.set({ status: 'pending', error: null })
		.where(and(eq(episode.id, id), sql`${episode.status} in ('error', 'ignored')`));
	wakeWorker();
}

/** Sets failed episodes aside: hidden and not retried until their file changes. */
export async function ignoreEpisodes(ids: number[]) {
	if (!ids.length) return;
	await db
		.update(episode)
		.set({ status: 'ignored' })
		.where(and(inArray(episode.id, ids), eq(episode.status, 'error')));
}

export async function startWorker() {
	if (started) return;
	started = true;

	const [saved] = await db.select({ state: worker.state }).from(worker);
	state = saved?.state ?? 'running';

	// Anything left half-done by a previous run starts over.
	const resumed = await db
		.update(episode)
		.set({ status: 'pending', progress: 0 })
		.where(eq(episode.status, 'processing'))
		.returning({ id: episode.id });
	if (resumed.length)
		log.info(
			'worker',
			`Retoma ${resumed.length === 1 ? 'el capítulo que quedó' : `los ${resumed.length} capítulos que quedaron`} a medias al reiniciar`,
			{ episodeIds: resumed.map((r) => r.id) }
		);
	await resumeLight();

	(async () => {
		while (true) {
			try {
				// Light versions (light.ts) when there is nothing to convert.
				if (state === 'running' && ((await processNext()) || (await makeNextLight()))) continue;
			} catch (error) {
				log.error('worker', 'Fallo inesperado del worker', { error });
			}
			await new Promise<void>((resolve) => {
				const timer = setTimeout(resolve, 30_000);
				wake = () => {
					clearTimeout(timer);
					resolve();
				};
			});
			wake = null;
		}
	})();
}

async function extractSubtitles(input: string, outDir: string, info: Probe, signal: AbortSignal) {
	const sources = [
		...textSubtitleStreams(info).map((s) => ({
			file: input,
			stream: s.index,
			lang: s.tags?.language
		})),
		...(await sidecarSubtitles(input)).map((s) => ({ ...s, stream: undefined }))
	];

	const tracks: SubtitleTrack[] = [];
	for (const [i, source] of sources.entries()) {
		const lang = normalizeLang(source.lang);
		const file = `sub_${i}_${lang}.vtt`;
		try {
			await toWebVtt(source.file, path.join(outDir, file), source.stream, signal);
		} catch (error) {
			if (signal.aborted) throw error;
			log.warn('worker', `Subtítulo ${source.file} (${lang}) descartado`, { error });
			continue;
		}
		const sameLang = tracks.filter((t) => t.lang === lang).length;
		tracks.push({
			lang,
			label: languageLabel(lang) + (sameLang ? ` (${sameLang + 1})` : ''),
			file
		});
	}
	return tracks;
}

async function directorySize(dir: string): Promise<number> {
	let total = 0;
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		total += entry.isDirectory() ? await directorySize(full) : (await stat(full)).size;
	}
	return total;
}

async function processNext() {
	const [claimed] = await db.execute<{ id: number }>(sql`
		update ${episode} set status = 'processing', progress = 0, error = null, updated_at = now()
		where id = (
			select e.id from ${episode} e
			join ${series} s on s.id = e.series_id
			where e.status = 'pending' and e.missing = false
			order by e.priority desc, s.queue_order nulls last, e.series_id, e.season, e.number
			limit 1
			for update of e skip locked
		)
		returning id
	`);
	if (!claimed) return false;

	// Read through Drizzle: raw rows would parse the UTC `timestamp` as local time.
	const [job] = await db
		.select({
			id: episode.id,
			sourcePath: episode.sourcePath,
			sourceSize: episode.sourceSize,
			sourceMtime: episode.sourceMtime,
			/** For audio the file does not say the language of. */
			seriesAudioLang: series.audioLang
		})
		.from(episode)
		.innerJoin(series, eq(series.id, episode.seriesId))
		.where(eq(episode.id, claimed.id));

	const abort = new AbortController();
	const { signal } = abort;
	current = { id: job.id, abort, durationSec: null, activeMs: 0, runningSince: Date.now() };

	const input = sourceFile(job.sourcePath);
	const output = hlsDir(job.id);
	const partial = `${output}.part`;
	log.info('worker', `Convirtiendo ${job.sourcePath}`, { episodeId: job.id });

	try {
		await rm(partial, { recursive: true, force: true });
		await mkdir(partial, { recursive: true });
		await mkdir(path.dirname(thumbFile(job.id)), { recursive: true });

		await access(input).catch(() => {
			throw new Error(
				'No se encuentra el original. Si se borró tras convertirlo, cópialo de nuevo a la carpeta de medios.'
			);
		});
		const info = await probe(input, signal);
		current.durationSec = Number(info.format.duration) || null;
		let lastWrite = 0;
		const { duration, audioTracks } = await transcodeHls(
			input,
			partial,
			info,
			(ratio) => {
				if (Date.now() - lastWrite < 2000) return;
				lastWrite = Date.now();
				db.update(episode)
					.set({ progress: ratio })
					.where(eq(episode.id, job.id))
					.catch(() => {});
			},
			signal
		);
		const subtitles = await extractSubtitles(input, partial, info, signal);
		signal.throwIfAborted();

		await rm(output, { recursive: true, force: true });
		await rename(partial, output);
		await rm(legacyVideoFile(job.id), { force: true });
		await thumbnail(input, thumbFile(job.id), info, duration * 0.15, { signal });
		await cropThumbnail(thumbFile(job.id));

		const size = await directorySize(output);
		const [updated] = await db
			.update(episode)
			.set({
				status: 'ready',
				progress: 1,
				priority: 0,
				durationSec: duration,
				convertSec: activeSeconds(),
				outputSize: size,
				audioTracks: assumeLanguage(audioTracks, job.seriesAudioLang),
				subtitles,
				// Its folder is new: no light version in it yet.
				light: null,
				lightError: null
			})
			.where(eq(episode.id, job.id))
			.returning({ id: episode.id });
		if (!updated) {
			// The series was deleted while converting.
			await removeEpisodeOutput(job.id);
			return true;
		}
		log.info(
			'worker',
			`Convertido ${job.sourcePath} (${(size / 1e6).toFixed(1)} MB, audio: ${audioTracks.map((t) => t.lang).join('/') || '—'}, subtítulos: ${subtitles.map((t) => t.lang).join('/') || '—'})`,
			{ episodeId: job.id, convertSec: activeSeconds() }
		);
		// Its subtitles, if Gestión → Subtítulos asks for them for new ones.
		void subtitleIfWanted('episode', job.id);
		await lightIfHeavy(job.id, duration).catch((error) =>
			log.warn('worker', 'No se pudo mirar si hace falta la versión ligera', {
				episodeId: job.id,
				error
			})
		);
		if (DELETE_SOURCES) await deleteSourceAfterConversion(job);
	} catch (error) {
		await rm(partial, { recursive: true, force: true });
		if (signal.aborted) {
			// Stopped or restarted from the library page: back to the queue, not an error.
			const [requeued] = await db
				.update(episode)
				.set({ status: 'pending', progress: 0 })
				.where(eq(episode.id, job.id))
				.returning({ id: episode.id });
			// Gone means its series was deleted: drop whatever was already written.
			if (!requeued) await removeEpisodeOutput(job.id);
			log.info('worker', `Cancelado ${job.sourcePath}`, { episodeId: job.id });
		} else {
			await db
				.update(episode)
				.set({
					status: 'error',
					error: error instanceof Error ? error.message : String(error),
					priority: 0
				})
				.where(eq(episode.id, job.id));
			log.error('worker', `Error al convertir ${job.sourcePath}`, { episodeId: job.id, error });
		}
	} finally {
		current = null;
	}
	return true;
}

async function deleteSourceAfterConversion(job: {
	id: number;
	sourcePath: string;
	sourceSize: number;
	sourceMtime: Date;
}) {
	try {
		const result = await removeSource(job);
		if (result === 'removed') {
			log.info('worker', `Original borrado: ${job.sourcePath}`, { episodeId: job.id });
		} else if (result === 'changed') {
			const info = await stat(sourceFile(job.sourcePath));
			if (Date.now() - info.mtime.getTime() >= 60_000) {
				// Not being written to, so this isn't a copy in progress: keep the original rather
				// than risk converting the same file in a loop.
				log.warn(
					'worker',
					`El original no coincide con lo convertido; no se borra: ${job.sourcePath}`,
					{
						episodeId: job.id
					}
				);
				return;
			}
			// Still being copied: convert the final file again once it settles.
			log.warn('worker', `El original cambió durante la conversión; se repite: ${job.sourcePath}`, {
				episodeId: job.id
			});
			await db
				.update(episode)
				.set({ status: 'pending', progress: 0, sourceSize: info.size, sourceMtime: info.mtime })
				.where(eq(episode.id, job.id));
		}
	} catch (error) {
		log.warn('worker', `No se pudo borrar el original: ${job.sourcePath}`, {
			episodeId: job.id,
			error
		});
	}
}
