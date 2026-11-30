import { count, desc, eq, sql } from 'drizzle-orm';
import { energySimulation } from '../db/schema.ts';
import { withFamily } from '../family.ts';
import type { Kitchen } from '../fridge.ts';

/**
 * Energía → Simulación, kept (#232): its query with a name, the family's; opened again, it is
 * worked out with the bills and plugs of that day.
 */

/** Per family: a list to choose from, not an archive. */
export const MAX_SIMULATIONS = 30;
export const MAX_SIMULATION_NAME = 60;

/** What the page reads from its query; anything else is not kept. */
const FIELD =
	/^(?:[a-d]_(?:nombre|tipo|precio|p1|p2|p3|pp1|pp2|unidad|kw1|kw2|cuota|promo|meses)|mover|aparato)$/;

/** Only the page's own fields, each short: the rest, out. Empty, nothing chosen. */
export function cleanQuery(query: string) {
	const kept = new URLSearchParams();
	for (const [key, value] of new URLSearchParams(query))
		if (FIELD.test(key) && value.trim()) kept.append(key, value.trim().slice(0, 80));
	return kept.toString();
}

export const simulationsOf = (k: Kitchen) =>
	k.run((tx) =>
		tx
			.select({
				id: energySimulation.id,
				name: energySimulation.name,
				query: energySimulation.query
			})
			.from(energySimulation)
			.orderBy(desc(energySimulation.createdAt), desc(energySimulation.id))
	);

/**
 * Kept with a name. With the name of one already kept (case aside), that one is written over: its
 * query, now this one (opened, changed and saved again). `replaced`, whether it was.
 */
export async function saveSimulation(
	userId: string,
	name: string,
	query: string
): Promise<{ problem: string } | { id: number; replaced: boolean }> {
	const clean = name.replace(/\s+/g, ' ').trim().slice(0, MAX_SIMULATION_NAME);
	if (!clean) return { problem: 'Ponle un nombre' };
	const kept = cleanQuery(query);
	if (!kept) return { problem: 'No hay nada que guardar: elige una oferta o un aparato y calcula' };
	return withFamily(userId, async (tx, { familyId }) => {
		const [same] = await tx
			.select({ id: energySimulation.id })
			.from(energySimulation)
			.where(sql`lower(${energySimulation.name}) = lower(${clean})`)
			.orderBy(desc(energySimulation.createdAt))
			.limit(1);
		if (same) {
			await tx
				.update(energySimulation)
				.set({ name: clean, query: kept })
				.where(eq(energySimulation.id, same.id));
			return { id: same.id, replaced: true };
		}
		const [{ n }] = (await tx.select({ n: count() }).from(energySimulation)) as [{ n: number }];
		if (n >= MAX_SIMULATIONS)
			return { problem: `Como mucho ${MAX_SIMULATIONS}: borra alguna antes` };
		const [row] = await tx
			.insert(energySimulation)
			.values({ familyId, name: clean, query: kept })
			.returning({ id: energySimulation.id });
		return { id: row!.id, replaced: false };
	});
}

export const deleteSimulation = (userId: string, id: number) =>
	withFamily(userId, (tx) => tx.delete(energySimulation).where(eq(energySimulation.id, id)));
