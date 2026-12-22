import type { Upload } from '@tus/server';
import { isAudioName } from '#lib/music-files.ts';
import { cleanRelative } from 'comun/upload-names.ts';

/** Música → Subir (#776): where what comes from the browser goes (upload.ts). */

export { cleanRelative };

export const UPLOADS = 'Subidas';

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
