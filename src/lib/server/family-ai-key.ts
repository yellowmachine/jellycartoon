/**
 * Whether the family has its OpenRouter key in Seilide, for a house that uses it (app-settings.ts
 * `openRouterConfig`): without one, the house has no AI, and what needs it is not shown, instead
 * of failing when used. Asked of Seilide's gateway (/api/casa/ia/v1/key: a 403 is no key) and
 * kept a while; kept, the old answer is given at once and a new one asked behind it, so a page
 * never waits on Seilide but the first time. Not known (Seilide not answering), it has one: the
 * AI would fail as before, but nothing is hidden for a moment's outage.
 */

/** A key there, asked again after this long; none, sooner, to see it as soon as it is put. */
const HAS_MS = 10 * 60_000;
const HAS_NOT_MS = 60_000;
const ASK_MS = 3_000;

let kept: { has: boolean; at: number; link: string } | null = null;
let asking: Promise<boolean> | null = null;

async function ask(link: { url: string; key: string }): Promise<boolean> {
	try {
		const res = await fetch(`${link.url}/api/casa/ia/v1/key`, {
			headers: { 'x-api-key': link.key },
			signal: AbortSignal.timeout(ASK_MS)
		});
		const has = res.status !== 403;
		kept = { has, at: Date.now(), link: link.url };
		return has;
	} catch {
		// Not known: kept as it was, asked again in a minute.
		kept = { has: kept?.has ?? true, at: Date.now() - HAS_MS + HAS_NOT_MS, link: link.url };
		return kept.has;
	} finally {
		asking = null;
	}
}

export async function familyHasAiKey(): Promise<boolean> {
	// Only here: what links to Seilide brings the database with it (as openrouter.ts `aiTarget`).
	const { cloudLink } = await import('#lib/server/kitchen.ts');
	return hasAiKeyAt(await cloudLink());
}

/** `familyHasAiKey` for this link to Seilide (null, not connected): apart, for the tests. */
export async function hasAiKeyAt(link: { url: string; key: string } | null): Promise<boolean> {
	if (!link) return false;
	const known = kept?.link === link.url ? kept : null;
	const fresh = known && Date.now() - known.at < (known.has ? HAS_MS : HAS_NOT_MS);
	if (fresh) return known.has;
	asking ??= ask(link);
	return known ? known.has : asking;
}

/** Seilide said, to a request, that the family has no key: so from now, until asked again. */
export function familyWithoutAiKey() {
	if (kept) kept = { ...kept, has: false, at: Date.now() };
}

/** For the tests. */
export function forgetFamilyAiKey() {
	kept = null;
	asking = null;
}
