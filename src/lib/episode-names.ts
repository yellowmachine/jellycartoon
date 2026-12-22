import { extensionOf } from './music-files.ts';

/**
 * What the names of the episodes' files say. Without Node, for the scan (library/scan.ts) and for
 * Series → Subir (#785), which shows how each one will be before sending it.
 */

export const VIDEO_EXTENSIONS = new Set([
	'.mkv',
	'.mp4',
	'.m4v',
	'.avi',
	'.mpg',
	'.mpeg',
	'.vob',
	'.ts',
	'.m2ts',
	'.webm',
	'.mov',
	'.ogv',
	'.wmv',
	'.flv'
]);

export interface ParsedEpisode {
	season: number;
	number: number | null;
	title: string;
}

/** yt-dlp turns `|` and `:` into their full-width forms; titles look like `Episode | Show | Channel`. */
const SEGMENT_SEPARATOR = /\s*[|｜：]\s*/;

const lastPart = (file: string) => file.slice(file.lastIndexOf('/') + 1);

const baseName = (file: string) =>
	lastPart(file)
		.slice(0, lastPart(file).length - extensionOf(file).length)
		// yt-dlp appends `[videoId]`.
		.replace(/\[[^\]]*\]/g, '');

const normalize = (segment: string) => cleanTitle(segment).toLowerCase();

/**
 * Title segments repeated across many files of a series (the show's name, the channel,
 * "FULL EPISODE"…) are noise, not episode titles.
 */
export function noiseSegments(files: string[]) {
	const counts = new Map<string, number>();
	for (const file of files) {
		const title = baseName(file)
			// Only the title part counts, not the `S01E07 - ` / `07 - ` prefix.
			.replace(/^.*?(?:s\d{1,2}\s*e\d{1,3}|\b\d{1,2}x\d{1,3}\b)/i, '')
			.replace(/^\s*\d{1,3}\b/, '');
		const segments = new Set(title.split(SEGMENT_SEPARATOR).map(normalize));
		for (const segment of segments) counts.set(segment, (counts.get(segment) ?? 0) + 1);
	}
	const threshold = Math.max(3, files.length * 0.3);
	return new Set([...counts].filter(([, count]) => count >= threshold).map(([segment]) => segment));
}

function pickTitle(raw: string, noise: Set<string>) {
	const segments = raw.split(SEGMENT_SEPARATOR).map(cleanTitle).filter(Boolean);
	return segments.find((s) => !noise.has(s.toLowerCase())) ?? segments[0] ?? '';
}

/**
 * Accepts `S01E02` or `1x02` anywhere in the name. Otherwise the season comes from a
 * `Temporada 1` / `Season 1` folder and the episode from a leading number (`03 - Title`);
 * files without one are numbered by file order.
 */
export function parseEpisode(relativeToSeries: string, noise = new Set<string>()): ParsedEpisode {
	const name = baseName(relativeToSeries);
	const dirs = relativeToSeries.slice(0, relativeToSeries.lastIndexOf('/') + 1);

	const sxe = name.match(/s(\d{1,2})\s*e(\d{1,3})/i) ?? name.match(/\b(\d{1,2})x(\d{1,3})\b/i);
	if (sxe) {
		const number = Number(sxe[2]);
		return {
			season: Number(sxe[1]),
			number,
			title: pickTitle(name.slice(sxe.index! + sxe[0].length), noise) || `Episodio ${number}`
		};
	}

	const seasonDir = dirs.match(/\b(?:temporada|season|t|s)\s*(\d{1,2})\b/i);
	const leading = name.match(/^\s*(\d{1,3})\b/);
	return {
		season: seasonDir ? Number(seasonDir[1]) : 1,
		number: leading ? Number(leading[1]) : null,
		title: pickTitle(leading ? name.slice(leading[0].length) : name, noise) || cleanTitle(name)
	};
}

/** Characters yt-dlp replaces because they are not allowed in file names. */
const FULL_WIDTH: Record<string, string> = {
	'？': '?',
	'＂': '"',
	'⧸': '/',
	'＊': '*',
	'＜': '<',
	'＞': '>'
};

export function cleanTitle(raw: string) {
	return raw
		.replace(/[？＂⧸＊＜＞]/g, (c) => FULL_WIDTH[c])
		.replace(/_+|\.(?=\S)/g, ' ')
		.replace(/\s+/g, ' ')
		.replace(/^[\s\-–:]+|[\s\-–:]+$/g, '')
		.trim();
}

export const SUBTITLE_EXTENSIONS = new Set(['.srt', '.vtt', '.ass', '.ssa']);

export const isVideoName = (name: string) => VIDEO_EXTENSIONS.has(extensionOf(name));
export const isSubtitleName = (name: string) => SUBTITLE_EXTENSIONS.has(extensionOf(name));
