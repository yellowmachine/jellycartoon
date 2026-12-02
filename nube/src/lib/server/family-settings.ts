import { familySettings } from './db/schema.ts';
import type { Place } from 'comun/weather.ts';
import type { Kitchen } from './fridge.ts';
import { openFor, sealFor } from './family-secret.ts';
import { NO_CREDIT, rememberBlock, unblock, type Block } from './ai-block.ts';
import type { AiState } from '#lib/ai-state.ts';

/** The family's settings row, if it has one. */
const settingsOf = async (k: Kitchen) => {
	const [row] = await k.run((tx) => tx.select().from(familySettings));
	return row ?? null;
};

/**
 * Whose each key is, as it is read: each request's cost is noted for its family (ai-spend.ts),
 * and openrouter.ts only knows the key it asked with.
 */
const keyFamilies = new Map<string, string>();

export const familyOfKey = (key: string) => keyFamilies.get(key) ?? null;

/** Its OpenRouter key, for the AI (recipes); null without one, or if it cannot be read. */
export async function openRouterKey(k: Kitchen) {
	const row = await settingsOf(k);
	const key = row?.openrouterKey ? await openFor(k.familyId, row.openrouterKey) : null;
	if (key) {
		keyFamilies.set(key, k.familyId);
		rememberBlock(
			key,
			row?.aiBlockedAt ? { at: row.aiBlockedAt, why: row.aiBlockedWhy ?? NO_CREDIT } : null
		);
	}
	return key;
}

/** How a key starts and ends: enough to recognise it in openrouter.ai/keys. */
const keyHint = (key: string) => `${key.slice(0, 12)}…${key.slice(-4)}`;

/** How it starts, for Ajustes: the key itself never leaves the server. */
export async function openRouterKeyStart(k: Kitchen) {
	const key = await openRouterKey(k);
	return key ? keyHint(key) : null;
}

/**
 * A new key, or none (null). The one before, if another, is still alive in OpenRouter (an app
 * cannot delete it): how it starts and ends is kept, for Ajustes to say to delete it there.
 */
export async function setOpenRouterKey(k: Kitchen, key: string | null) {
	// Another key: the AI stopped with the one before goes on (ai-block.ts).
	const before = await openRouterKey(k);
	if (before) unblock(before);
	const openrouterKey = key ? await sealFor(k.familyId, key) : null;
	const set = {
		openrouterKey,
		aiBlockedAt: null,
		aiBlockedWhy: null,
		// The same one again (to unblock it): nothing to delete.
		...(before && before !== key
			? { openrouterOldKey: keyHint(before), openrouterOldAt: new Date() }
			: {})
	};
	await k.run((tx) =>
		tx
			.insert(familySettings)
			.values({ familyId: k.familyId, ...set })
			.onConflictDoUpdate({ target: familySettings.familyId, set })
	);
}

/** The key before, still to be deleted in openrouter.ai/keys: how it starts and ends, and when. */
export async function oldOpenRouterKey(k: Kitchen) {
	const row = await settingsOf(k);
	return row?.openrouterOldKey ? { hint: row.openrouterOldKey, at: row.openrouterOldAt } : null;
}

/** «Ya la he borrado». */
export async function forgetOldOpenRouterKey(k: Kitchen) {
	await k.run((tx) =>
		tx.update(familySettings).set({ openrouterOldKey: null, openrouterOldAt: null })
	);
}

/** The family's AI stopped, or going again (null), as ai-block.ts says: kept for a restart. */
export async function keepBlock(k: Kitchen, block: Block | null) {
	const set = { aiBlockedAt: block?.at ?? null, aiBlockedWhy: block?.why ?? null };
	await k.run((tx) =>
		tx
			.insert(familySettings)
			.values({ familyId: k.familyId, ...set })
			.onConflictDoUpdate({ target: familySettings.familyId, set })
	);
}

/** Stopped (ai-block.ts), and why: for the banner of who runs the family; null, going. */
export async function aiBlockOf(k: Kitchen): Promise<Block | null> {
	const row = await settingsOf(k);
	return row?.aiBlockedAt ? { at: row.aiBlockedAt, why: row.aiBlockedWhy ?? NO_CREDIT } : null;
}

/**
 * The family's AI for its pages (lib/ai-state.ts): ready, without a key, or stopped, with why.
 * A key that cannot be read counts as none.
 */
export async function aiStateOf(k: Kitchen): Promise<AiState> {
	const [key, block] = await Promise.all([openRouterKey(k), aiBlockOf(k)]);
	if (!key) return { status: 'sin-clave' };
	return block ? { status: 'parada', why: block.why } : { status: 'lista' };
}

/** Its openrouteservice key, for the road mode's routes; null without one. */
export async function orsKey(k: Kitchen) {
	const row = await settingsOf(k);
	return row?.orsKey ? openFor(k.familyId, row.orsKey) : null;
}

/** How it starts, for Ajustes. */
export async function orsKeyStart(k: Kitchen) {
	const key = await orsKey(k);
	return key ? `${key.slice(0, 8)}…${key.slice(-4)}` : null;
}

/** A new key, or none (null). */
export async function setOrsKey(k: Kitchen, key: string | null) {
	const value = key ? await sealFor(k.familyId, key) : null;
	await k.run((tx) =>
		tx
			.insert(familySettings)
			.values({ familyId: k.familyId, orsKey: value })
			.onConflictDoUpdate({ target: familySettings.familyId, set: { orsKey: value } })
	);
}

/** The recipe whose picture is behind the book's page; null: none. */
export async function recipesBackdropId(k: Kitchen) {
	return (await settingsOf(k))?.recipesBackdrop ?? null;
}

/** This recipe's picture behind the book's page, or (if it already is) no picture. */
export async function toggleRecipesBackdrop(k: Kitchen, id: number) {
	const recipesBackdrop = (await recipesBackdropId(k)) === id ? null : id;
	await k.run((tx) =>
		tx
			.insert(familySettings)
			.values({ familyId: k.familyId, recipesBackdrop })
			.onConflictDoUpdate({ target: familySettings.familyId, set: { recipesBackdrop } })
	);
}

/** The sections it chose to have out or not (Ajustes → Familia → Secciones, nav.ts). */
export async function familySections(k: Kitchen) {
	return (await settingsOf(k))?.sections ?? {};
}

export async function setFamilySections(k: Kitchen, sections: Record<string, boolean>) {
	await k.run((tx) =>
		tx
			.insert(familySettings)
			.values({ familyId: k.familyId, sections })
			.onConflictDoUpdate({ target: familySettings.familyId, set: { sections } })
	);
}

/** «Dónde vivís» (Ajustes → Familia), for the weather; null, not said. */
export async function familyPlace(k: Kitchen) {
	return (await settingsOf(k))?.place ?? null;
}

/** Where the family lives, or nowhere (null). */
export async function setFamilyPlace(k: Kitchen, place: Place | null) {
	await k.run((tx) =>
		tx
			.insert(familySettings)
			.values({ familyId: k.familyId, place })
			.onConflictDoUpdate({ target: familySettings.familyId, set: { place } })
	);
}
