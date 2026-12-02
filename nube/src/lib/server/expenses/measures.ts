import { inArray, sql } from 'drizzle-orm';
import { lineKey } from 'comun/expenses.ts';
import { productMeasure } from '#lib/server/db/schema.ts';
import { openRouterKey } from '#lib/server/family-settings.ts';
import { houseKitchen, type Kitchen } from '#lib/server/fridge.ts';
import { completeJson } from '#lib/server/openrouter.ts';
import { cleanKind, type Measure } from '#lib/measures.ts';
import {
	MEASURES_SCHEMA,
	measuresFromAnswer,
	measuresPrompt,
	type ProductToMeasure
} from './measures-parse.ts';

/**
 * Each product's measure (product_measure), for the price by litre or kilo in Gastos → Búsqueda:
 * those of the lines a search finds, read by the AI in the background the first time (as
 * Calorías, calories.ts), or written by hand. Those measured before kinds (#672), read again for
 * it: the whole measure if by the AI, only the kind if by hand.
 */

export type KnownMeasure = Measure & { byHand: boolean };

/** The measures known of these products (by lineKey). */
export async function measuresOf(k: Kitchen, keys: string[]): Promise<Map<string, KnownMeasure>> {
	if (!keys.length) return new Map();
	const rows = await k.run((tx) =>
		tx.select().from(productMeasure).where(inArray(productMeasure.text, keys))
	);
	return new Map(
		rows.map((r) => [
			r.text,
			{
				byWeight: r.byWeight,
				units: r.units,
				size: r.size,
				unit: r.unit,
				kind: r.kind,
				byHand: r.byHand
			}
		])
	);
}

/** Products in one request, and at most in one go: the rest, the next time the page asks. */
const BATCH = 40;
const MAX_PRODUCTS = 200;

/** The families measuring now, and why the last time stopped, if it failed. */
const running = new Set<string>();
const lastProblem = new Map<string, string>();
/** When the last go failed: not tried again before RETRY_MS, so the page shows why and stops asking. */
const failedAt = new Map<string, number>();
const RETRY_MS = 60_000;

export const isMeasuring = (familyId: string) => running.has(familyId);
export const measureProblem = (familyId: string) => lastProblem.get(familyId) ?? null;

/**
 * These products, without a measure yet, read by the AI with the family's key, a batch at a time;
 * one go at a time per family. Never in the way: a failure is noted for the page and stops it.
 */
export function measureMissing(familyId: string, products: ProductToMeasure[]): Promise<void> {
	if (running.has(familyId) || !products.length) return Promise.resolve();
	if (Date.now() - (failedAt.get(familyId) ?? 0) < RETRY_MS) return Promise.resolve();
	running.add(familyId);
	return (async () => {
		const k = houseKitchen(familyId);
		try {
			const apiKey = await openRouterKey(k);
			if (!apiKey) {
				lastProblem.set(
					familyId,
					'Para leer las medidas hace falta la clave de OpenRouter (Ajustes → Conexiones → IA)'
				);
				failedAt.set(familyId, Date.now());
				return;
			}
			const pending = products.slice(0, MAX_PRODUCTS);
			for (let i = 0; i < pending.length; i += BATCH) {
				const batch = pending.slice(i, i + BATCH);
				const answer = await completeJson<unknown>({
					apiKey,
					label: `Medidas de productos (${batch.length})`,
					system: 'Lees en los textos de tickets de compra cuánto mide cada producto.',
					prompt: measuresPrompt(batch),
					name: 'medidas',
					schema: MEASURES_SCHEMA,
					timeoutMs: 120_000,
					maxTokens: 4_096
				});
				const found = measuresFromAnswer(batch, answer);
				await keepRead(k, batch, found);
			}
			lastProblem.delete(familyId);
			failedAt.delete(familyId);
		} catch (error) {
			console.warn('[medidas] No se pudieron leer', String(error));
			lastProblem.set(familyId, error instanceof Error ? error.message : String(error));
			failedAt.set(familyId, Date.now());
		} finally {
			running.delete(familyId);
		}
	})();
}

/**
 * What the AI read of a batch, kept. One it skipped, without a measure (else the page would ask for
 * it for ever). One there already, measured before kinds (#672): by the AI, all of it again; by
 * hand, only its kind. One with its kind, untouched.
 */
export function keepRead(k: Kitchen, batch: ProductToMeasure[], found: Map<string, Measure>) {
	return k.run((tx) =>
		tx
			.insert(productMeasure)
			.values(
				batch.map((p) => ({
					familyId: k.familyId,
					text: p.key,
					...(found.get(p.key) ?? {
						byWeight: false,
						units: 1,
						size: null,
						unit: null,
						kind: cleanKind(p.key)
					})
				}))
			)
			.onConflictDoUpdate({
				target: [productMeasure.familyId, productMeasure.text],
				set: {
					byWeight: sql`case when ${productMeasure.byHand} then ${productMeasure.byWeight} else excluded.by_weight end`,
					units: sql`case when ${productMeasure.byHand} then ${productMeasure.units} else excluded.units end`,
					size: sql`case when ${productMeasure.byHand} then ${productMeasure.size} else excluded.size end`,
					unit: sql`case when ${productMeasure.byHand} then ${productMeasure.unit} else excluded.unit end`,
					kind: sql`coalesce(${productMeasure.kind}, excluded.kind)`,
					updatedAt: new Date()
				},
				setWhere: sql`${productMeasure.kind} is null`
			})
	);
}

/** A product's measure as written by a person: the AI leaves it as it is. False: no such text. */
export async function correctMeasure(k: Kitchen, text: string, m: Measure) {
	const key = lineKey(text);
	if (!key) return false;
	const known = !m.byWeight && m.size !== null && m.size > 0 && m.unit !== null;
	const values = {
		byWeight: m.byWeight,
		units: m.byWeight ? 1 : m.units,
		size: known ? m.size : null,
		unit: known ? m.unit : null,
		kind: cleanKind(m.kind),
		byHand: true,
		updatedAt: new Date()
	};
	await k.run((tx) =>
		tx
			.insert(productMeasure)
			.values({ familyId: k.familyId, text: key, ...values })
			.onConflictDoUpdate({ target: [productMeasure.familyId, productMeasure.text], set: values })
	);
	return true;
}
