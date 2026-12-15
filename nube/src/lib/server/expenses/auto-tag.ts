import { eq, sql } from 'drizzle-orm';
import { expenseTag, expenseTagRule, expenseTagSeen } from '#lib/server/db/schema.ts';
import { openRouterKey } from '#lib/server/family-settings.ts';
import { houseKitchen, type Kitchen } from '#lib/server/fridge.ts';
import { completeJson } from '#lib/server/openrouter.ts';
import {
	AUTO_TAG_SYSTEM,
	autoTagPrompt,
	autoTagSchema,
	tagsFromAnswer,
	type TagShown,
	type TextAsked
} from './auto-tag-parse.ts';
import { lineTexts, markSeen, newestTag } from './own-tags.ts';

/**
 * Etiquetas por la IA (#459, phase 4), as grupo-amigos does with its categories: the texts of the
 * receipts with no own tag, given one of the family's tags by the AI when one fits, marked as its
 * own (byAi) for a person to review in Dinero → Etiquetas. Only the tags there are, never new
 * ones. Those it leaves with none are kept as seen (expenseTagSeen) and not asked again until the
 * family has a newer tag. A person's choice the AI never touches. In the background, one at a
 * time per family: when Etiquetas is opened and after each receipt, never in anyone's way.
 */

/** Texts in one request, and requests in one go: the rest, the next time. */
const BATCH = 40;
const MAX_BATCHES = 10;
/** At most, the texts a person tagged shown as examples of each tag. */
const EXAMPLES = 6;

/** The families tagging now, and why the last time stopped, if it failed. */
const running = new Set<string>();
const lastProblem = new Map<string, string>();

export const isAutoTagging = (familyId: string) => running.has(familyId);
export const autoTagProblem = (familyId: string) => lastProblem.get(familyId) ?? null;

/** The family's tags, with a few texts a person gave each. */
const tagsShown = (k: Kitchen): Promise<TagShown[]> =>
	k.run(async (tx) => {
		const [tags, rules] = await Promise.all([
			tx.select({ id: expenseTag.id, name: expenseTag.name }).from(expenseTag),
			tx
				.select({ text: expenseTagRule.text, tagId: expenseTagRule.tagId })
				.from(expenseTagRule)
				.where(eq(expenseTagRule.byAi, false))
		]);
		return tags.map((t) => ({
			...t,
			examples: rules
				.filter((r) => r.tagId === t.id)
				.slice(0, EXAMPLES)
				.map((r) => r.text)
		}));
	});

/** The texts with no own tag not yet seen with the tags there are now: the most bought first. */
export async function pendingTexts(k: Kitchen): Promise<TextAsked[]> {
	const { newest, done } = await k.run(async (tx) => {
		const [newest, rules, seen] = await Promise.all([
			newestTag(tx),
			tx.select({ text: expenseTagRule.text }).from(expenseTagRule),
			tx.select({ text: expenseTagSeen.text, upTo: expenseTagSeen.upTo }).from(expenseTagSeen)
		]);
		const done = new Set(rules.map((r) => r.text));
		for (const s of seen) if (s.upTo >= newest) done.add(s.text);
		return { newest, done };
	});
	if (!newest) return [];
	return (await lineTexts(k))
		.filter((t) => !done.has(t.key))
		.map(({ key, text }) => ({ key, text }));
}

/**
 * The texts pending, tagged by the AI with the family's key, a batch at a time; one at a time per
 * family. A failure is noted for the page and stops it; what was done stays.
 */
export function autoTagMissing(familyId: string): Promise<void> {
	if (running.has(familyId)) return Promise.resolve();
	running.add(familyId);
	return (async () => {
		const k = houseKitchen(familyId);
		try {
			const pending = (await pendingTexts(k)).slice(0, BATCH * MAX_BATCHES);
			if (!pending.length) {
				lastProblem.delete(familyId);
				return;
			}
			const apiKey = await openRouterKey(k);
			if (!apiKey) {
				lastProblem.set(
					familyId,
					'Para etiquetarlos hace falta la clave de OpenRouter (Ajustes → Conexiones → IA)'
				);
				return;
			}
			for (let i = 0; i < pending.length; i += BATCH) {
				const batch = pending.slice(i, i + BATCH);
				// Each time, the tags as they are: one deleted meanwhile is not offered.
				const tags = await tagsShown(k);
				if (!tags.length) break;
				const answer = await completeJson<unknown>({
					apiKey,
					label: `Etiquetar líneas (${batch.length} textos)`,
					system: AUTO_TAG_SYSTEM,
					prompt: autoTagPrompt(tags, batch),
					name: 'etiquetas',
					schema: autoTagSchema(tags.map((t) => t.name)),
					timeoutMs: 120_000,
					maxTokens: 4_096
				});
				const { tagged, none } = tagsFromAnswer(tags, batch, answer);
				await k.run(async (tx) => {
					// Only tags still there now (deleted meanwhile, the line stays as it was).
					const there = new Set(
						(await tx.select({ id: expenseTag.id }).from(expenseTag)).map((t) => t.id)
					);
					const rows = [...tagged]
						.filter(([, tagId]) => there.has(tagId))
						.map(([text, tagId]) => ({ familyId, text, tagId, byAi: true }));
					// One tagged by a person meanwhile stays as they left it.
					if (rows.length) await tx.insert(expenseTagRule).values(rows).onConflictDoNothing();
					await markSeen(tx, familyId, none);
				});
			}
			lastProblem.delete(familyId);
		} catch (error) {
			console.warn('[etiquetas] No se pudieron etiquetar', String(error));
			lastProblem.set(familyId, error instanceof Error ? error.message : String(error));
		} finally {
			running.delete(familyId);
		}
	})();
}

/** After a receipt: its new texts, if the family has tags. Never in the way of who saved it. */
export async function autoTagAfterReceipt(k: Kitchen) {
	try {
		const [any] = await k.run((tx) =>
			tx
				.select({ one: sql`1` })
				.from(expenseTag)
				.limit(1)
		);
		if (any) void autoTagMissing(k.familyId);
	} catch (error) {
		console.warn('[etiquetas] No se pudo mirar si etiquetar', String(error));
	}
}
