import type { Upload } from '@tus/server';
import { isAudioName } from '#lib/music-files.ts';

/** Música → Subir (#776): where what comes from the browser goes (upload.ts). */

export const UPLOADS = 'Subidas';

/**
 * A name from the browser, as a path inside Subidas: no `..`, no names hidden by a dot (the scan
 * would not see them), no control characters nor backslashes. Null if nothing is left.
 */
export function cleanRelative(value: string): string | null {
	const parts = value
		.split('/')
		.map((p) =>
			p
				// eslint-disable-next-line no-control-regex
				.replace(/[\u0000-\u001f\u007f\\]/g, '')
				.trim()
				.replace(/^\.+/, '')
				.trim()
				.slice(0, 200)
		)
		.filter(Boolean);
	return parts.length ? parts.join('/') : null;
}

/** Where an upload goes, relative to the music folder: `Subidas/<folder>/<path>`; null if not audio. */
export function uploadTarget(metadata: Upload['metadata']): string | null {
	const inside = cleanRelative(`${metadata?.folder ?? ''}/${metadata?.path ?? ''}`);
	return inside && isAudioName(inside) ? `${UPLOADS}/${inside}` : null;
}

/** `Subidas/…` inside it, cleaned; null for Subidas itself, its pieces, or anything outside. */
export function insideUploads(value: string): string | null {
	const clean = cleanRelative(value);
	if (!clean?.startsWith(`${UPLOADS}/`)) return null;
	return clean;
}
