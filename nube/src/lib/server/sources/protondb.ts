import { PROTON_TIERS } from '#lib/pizca-seilide.ts';

/**
 * ProtonDB as a source of Pizca's (#711): how a Steam game runs on Linux, by its app id, from its
 * public summary. A fixed address: only the app id goes in it, and only digits. Kept a day, as
 * ratings move slowly and an order may ask for the same game again.
 */

export interface ProtonSummary {
	tier: (typeof PROTON_TIERS)[number] | null;
	reports: number | null;
}

const DAY_MS = 24 * 3_600_000;
/** More than a summary is not one. */
const MAX_BYTES = 64 * 1024;
const TIMEOUT_MS = 5_000;
const kept = new Map<string, { at: number; summary: ProtonSummary | null }>();

/** Its summary as ProtonDB writes it, checked; null if not a summary. */
export function parseProtonSummary(body: unknown): ProtonSummary | null {
	if (!body || typeof body !== 'object') return null;
	const b = body as Record<string, unknown>;
	const tier = PROTON_TIERS.find((t) => t === b.tier) ?? null;
	const reports = Number.isFinite(b.total) ? Number(b.total) : null;
	return tier === null && reports === null ? null : { tier, reports };
}

/**
 * A Steam game's summary; null if ProtonDB does not have it (or it did not answer: an order then
 * goes on with none, as with a game not rated). `get`, for the tests.
 */
export async function protonSummary(
	app: string,
	get: typeof fetch = fetch
): Promise<ProtonSummary | null> {
	if (!/^\d{1,10}$/.test(app)) return null;
	const was = kept.get(app);
	if (was && Date.now() - was.at < DAY_MS) return was.summary;
	let summary: ProtonSummary | null = null;
	try {
		const res = await get(`https://www.protondb.com/api/v1/reports/summaries/${app}.json`, {
			headers: { Accept: 'application/json', 'User-Agent': 'Seilide' },
			redirect: 'error',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (res.ok) {
			const text = await res.text();
			if (text.length <= MAX_BYTES) summary = parseProtonSummary(JSON.parse(text));
		} else if (res.status !== 404) {
			console.warn('[pizca] ProtonDB contesta', res.status);
			return null;
		}
	} catch (error) {
		console.warn('[pizca] ProtonDB no contesta:', error instanceof Error ? error.message : error);
		return null;
	}
	kept.set(app, { at: Date.now(), summary });
	return summary;
}
