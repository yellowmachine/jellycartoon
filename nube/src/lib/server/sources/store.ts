import { and, asc, eq } from 'drizzle-orm';
import { pizcaSource } from '#lib/server/db/schema.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { sourceProblem, type SourceDef } from '#lib/pizca/source.ts';

/**
 * The family's sources for Pizca (#711, «Reglas → Fuentes»): added by any adult (children never
 * get to Reglas), each checked before it is kept, gone with one tap.
 */

export interface SavedSource {
	id: number;
	def: SourceDef;
	createdAt: Date;
}

export async function listSources(k: Kitchen): Promise<SavedSource[]> {
	return k.run((tx) =>
		tx
			.select({ id: pizcaSource.id, def: pizcaSource.def, createdAt: pizcaSource.createdAt })
			.from(pizcaSource)
			.where(eq(pizcaSource.familyId, k.familyId))
			.orderBy(asc(pizcaSource.name))
	);
}

/** Kept, if well made and its name is free; why not, in Spanish. */
export async function addSource(
	k: Kitchen,
	userId: string,
	def: SourceDef
): Promise<string | null> {
	const problem = sourceProblem(def);
	if (problem) return problem;
	const made = await k.run((tx) =>
		tx
			.insert(pizcaSource)
			.values({ familyId: k.familyId, name: def.name, def, addedBy: userId })
			.onConflictDoNothing()
			.returning({ id: pizcaSource.id })
	);
	return made.length ? null : `Ya hay una fuente «${def.name}».`;
}

export async function deleteSource(k: Kitchen, id: number) {
	await k.run((tx) =>
		tx.delete(pizcaSource).where(and(eq(pizcaSource.familyId, k.familyId), eq(pizcaSource.id, id)))
	);
}
