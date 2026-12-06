import { FetchError, fetchPublic } from '#lib/server/public-fetch.ts';
import { sourceResults, sourceUrl, type SourceDef } from '#lib/pizca/source.ts';

/**
 * A family's source read (#711, pizca/source.ts): its address with what is asked (each hole only
 * of its kind), from the public internet only (public-fetch.ts: never the house's network nor the
 * compose's services), redirected only within the same site, small and quick. Each answer kept an hour: an order may ask
 * for the same again, and the site is not asked once per wish.
 */

const HOUR_MS = 3_600_000;
const MAX_BYTES = 256 * 1024;
const TIMEOUT_MS = 5_000;
const kept = new Map<string, { at: number; results: Record<string, unknown>[] }>();

/** Why it could not, for «Probar» and the log; the order goes on with none. */
export class SourceError extends Error {}

/** The public internet, as a source is asked: JSON, small, quick, only within its site. */
const getPublic = async (url: string) =>
	(
		await fetchPublic(url, {
			headers: { Accept: 'application/json', 'User-Agent': 'Seilide' },
			timeoutMs: TIMEOUT_MS,
			maxBytes: MAX_BYTES,
			redirects: 'sameHost',
			json: true
		})
	).body;

/** Its results for these arguments: none if the site has nothing (404). `get`, for the tests. */
export async function readSource(
	d: SourceDef,
	args: Record<string, unknown>,
	get: (url: string) => Promise<string> = getPublic
): Promise<Record<string, unknown>[]> {
	const url = sourceUrl(d, args);
	if (typeof url !== 'string') throw new SourceError(url.problem);
	const was = kept.get(url);
	if (was && Date.now() - was.at < HOUR_MS) return was.results;
	let body: string;
	try {
		body = await get(url);
	} catch (error) {
		if (error instanceof FetchError && error.status === 404) {
			kept.set(url, { at: Date.now(), results: [] });
			return [];
		}
		const why = error instanceof Error ? error.message : String(error);
		// Said so it can be fixed: a summary's address, not the whole page (Steam's reviews, #711).
		throw new SourceError(
			why === 'La página es demasiado grande'
				? `La respuesta pasa de ${MAX_BYTES / 1024} KB: hace falta una dirección que dé solo el resumen`
				: why
		);
	}
	let json: unknown;
	try {
		json = JSON.parse(body);
	} catch {
		throw new SourceError('No contesta en JSON');
	}
	const results = sourceResults(d, json, args);
	kept.set(url, { at: Date.now(), results });
	return results;
}
