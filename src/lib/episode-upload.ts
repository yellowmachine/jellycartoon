import {
	isSubtitleName,
	isVideoName,
	noiseSegments,
	parseEpisode,
	SUBTITLE_EXTENSIONS,
	VIDEO_EXTENSIONS
} from './episode-names.ts';
import { extensionOf } from './music-files.ts';
import { cleanRelative, cutBytes, toFileName } from 'comun/upload-names.ts';

/**
 * Series → Subir (#785): what each file chosen will be, before sending it, and the name it is kept
 * under, which the scan reads back to the same. For the page and for the server.
 */

export interface EpisodePlan {
	season: number;
	number: number;
	/** '' without one: the scan calls it «Episodio 3». */
	title: string;
}

/** One the series has: `size`, its original's in bytes, known after deleting it too. */
export interface EpisodeThere {
	season: number;
	number: number;
	size: number;
}

/**
 * In the order given. Those without a number go on after the last of their season; one the series
 * has already (the same bytes) keeps the number it got, not to be sent as another. `season`, when
 * the names do not say.
 */
export function planEpisodes(
	files: { path: string; size: number }[],
	there: EpisodeThere[] = [],
	season?: number
): EpisodePlan[] {
	const noise = noiseSegments(files.map((f) => f.path));
	const parsed = files.map((f) => {
		const e = parseEpisode(f.path, noise);
		if (season !== undefined) return { ...e, season };
		const same = e.number === null && there.find((t) => t.size === f.size);
		return same ? { ...e, season: same.season, number: same.number } : e;
	});
	const last = new Map<number, number>();
	for (const e of [...there, ...parsed])
		if (e.number !== null) last.set(e.season, Math.max(e.number, last.get(e.season) ?? 0));
	return parsed.map((e) => {
		const number = e.number ?? (last.get(e.season) ?? 0) + 1;
		if (e.number === null) last.set(e.season, number);
		return { season: e.season, number, title: /^Episodio \d+$/.test(e.title) ? '' : e.title };
	});
}

const withoutExtension = (p: string) => p.slice(0, p.length - extensionOf(p).length);

/**
 * The video a loose subtitle is of, and its language: `Name.es.srt` beside `Name.mkv`, or the
 * same season and number under another name. Null if it is of none of them.
 */
export function subtitleOf(subtitle: string, videos: string[]) {
	const base = withoutExtension(subtitle);
	const video = videos.findIndex((v) => {
		const own = withoutExtension(v);
		return base === own || base.startsWith(`${own}.`);
	});
	const lang = (rest: string) => (/^[a-z]{2,3}(-[a-z0-9]{2,4})?$/i.test(rest) ? rest : '');
	if (video >= 0)
		return { video, lang: lang(base.slice(withoutExtension(videos[video]).length + 1)) };

	const mine = parseEpisode(subtitle);
	if (mine.number === null) return null;
	const same = videos.findIndex((v) => {
		const e = parseEpisode(v);
		return e.season === mine.season && e.number === mine.number;
	});
	if (same < 0) return null;
	const dot = base.lastIndexOf('.');
	return { video: same, lang: dot > base.lastIndexOf('/') ? lang(base.slice(dot + 1)) : '' };
}

/** A title's part of a file name, short enough with what goes around it. */
function fileTitle(title: string) {
	// `:` and `|` first: the scan would take them as separating the title from the show's name.
	const safe = toFileName(title.replace(/\s*[:|｜：]\s*/g, ' - ')).trim();
	return cleanRelative(cutBytes(safe, 180).trim()) ?? '';
}

/** `Temporada 1/S01E03 - El fin.mkv`, inside the series' folder; null if it is not an episode. */
export function episodeFile(plan: EpisodePlan, filename: string, lang = '') {
	const { season, number } = plan;
	if (!Number.isInteger(season) || season < 0 || season > 99) return null;
	if (!Number.isInteger(number) || number < 0 || number > 999) return null;
	const extension = extensionOf(filename);
	const subtitle = SUBTITLE_EXTENSIONS.has(extension);
	if (!subtitle && !VIDEO_EXTENSIONS.has(extension)) return null;
	const two = (n: number) => String(n).padStart(2, '0');
	const title = fileTitle(plan.title);
	const name = `S${two(season)}E${two(number)}${title ? ` - ${title}` : ''}`;
	const language = subtitle && /^[a-z0-9-]{2,8}$/i.test(lang) ? `.${lang}` : '';
	return `Temporada ${season}/${name}${language}${extension}`;
}

/** A new series' folder, from its name; null if nothing is left of it. */
export const seriesFolder = (name: string) => cleanRelative(name.replaceAll('/', ' ')) ?? null;

export { isSubtitleName, isVideoName };
