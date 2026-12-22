import type { Upload } from '@tus/server';
import { isAudioName } from '#lib/music-files.ts';
import { cleanRelative } from 'comun/upload-names.ts';

/** Música → Subir (#776): where what comes from the browser goes (upload.ts). */

/**
 * The only folder uploads go to in a house whose compose.prod.yaml still mounts the rest of the
 * music read-only (before 2026-12-22); with the new one, any folder.
 */
export const UPLOADS = 'Subidas';

/** Where uploads may go, relative to the music folder: all of it, or only Subidas. */
export type UploadBase = '' | typeof UPLOADS;

/**
 * A folder that is already there, as it is written on the disk (not cleaned: it would be another
 * one). '' the top; null, not a folder of the music: `..`, or hidden by a dot (the scan skips it).
 */
export function folderAsIs(value: string): string | null {
	const parts = value.split('/').filter(Boolean);
	return parts.some((p) => p.startsWith('.') || p.includes('\0')) ? null : parts.join('/');
}

const join = (...parts: string[]) => parts.filter(Boolean).join('/');

/** Where an upload goes, relative to the music folder: `<base>/<folder>/<path>`; null if not audio. */
export function uploadTarget(metadata: Upload['metadata'], base: UploadBase): string | null {
	const folder = folderAsIs(metadata?.folder ?? '');
	const inside = cleanRelative(metadata?.path ?? '');
	return folder !== null && inside && isAudioName(inside) ? join(base, folder, inside) : null;
}

/** A new folder's path inside `parent` (relative to `base`, both); null if the name is not valid. */
export function newFolder(parent: string, name: string): string | null {
	const folder = folderAsIs(parent);
	const clean = cleanRelative(name);
	return folder !== null && clean ? join(folder, clean) : null;
}

/** Whether it is inside Subidas (not Subidas itself): everything there was put there to be changed. */
export const insideUploads = (value: string) =>
	folderAsIs(value) === value && value.startsWith(`${UPLOADS}/`);
