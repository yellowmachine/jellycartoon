import { extensionOf } from './music-files.ts';
import { cleanRelative, cutBytes, fromFileName, toFileName } from 'comun/upload-names.ts';

/**
 * Title and year from a film's file name without extension (or its folder's name), e.g. `A Fistful of Dollars (1964)` or the
 * names MakeMKV leaves: `Psycho_t02`, `Wall•e Disc 1 T02`, `Hotel Transylvania 3-Fpl Mainfeature T15`.
 */
export function parseMovieName(name: string) {
	let title = fromFileName(name)
		.replace(/_+/g, ' ')
		// MakeMKV's title number, sometimes after its "main feature" label.
		.replace(/[\s-]+(?:fpl\s+mainfeature\s+)?t\d{2,3}$/i, '')
		.replace(/\s+disc\s*\d+$/i, '')
		.replace(/\s+/g, ' ')
		.trim();

	let year: number | null = null;
	const withYear = title.match(/^(.+?)\s*\((\d{4})\)$/);
	if (withYear && Number(withYear[2]) >= 1880 && Number(withYear[2]) <= 2100) {
		title = withYear[1];
		year = Number(withYear[2]);
	}

	// `la_niebla` → `La niebla`; `¡cómo…` and the like are left alone.
	title = title.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
	return { title, year };
}

/** What tells a release's year from a title's number: `The.Matrix.1999.1080p.BluRay.mkv`. */
const RELEASE =
	/^(.+)[\s([]+((?:19|20)\d{2})[\s)\]]+.*\b(?:\d{3,4}p|4k|uhd|blu-?ray|b[dr]rip|web-?dl|web-?rip|dvd-?rip|hdtv|remux|[xh] ?26[45]|hevc|xvid)\b/i;

/**
 * Cine → Subir (#785): the title and year proposed for a file, to be corrected before sending it.
 * `Alien/title_t00.mkv`, as MakeMKV leaves it: its folder's name.
 */
export function suggestFilm(path: string) {
	const parts = path.split('/');
	const file = parts.pop()!;
	const name = file.slice(0, file.length - extensionOf(file).length);
	const folder = parts.pop();
	const plain = parseMovieName(folder && /^title[\s_]*t?\d*$/i.test(name) ? folder : name);
	if (plain.year) return plain;
	const release = plain.title.replace(/\./g, ' ').match(RELEASE);
	return release ? { title: release[1].trim(), year: Number(release[2]) } : plain;
}

/** `Título (1999).mkv`, which the scan reads back to the same; null without a title. */
export function filmFile(title: string, year: number | null, filename: string) {
	const name = cleanRelative(cutBytes(toFileName(title.trim()), 220).trim());
	if (!name || (year !== null && !validYear(year))) return null;
	return `${name}${year ? ` (${year})` : ''}${extensionOf(filename)}`;
}

export const validYear = (year: number) => Number.isInteger(year) && year >= 1880 && year <= 2100;
