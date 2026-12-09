import type { SnapOrder, SnapOrderResult, SnapStatus } from 'comun/snap-control.ts';
import { createSatelliteTasks, SatelliteSilent } from '#lib/server/plugs/satellite-tasks.ts';
import { nudgeSatellite, presenceOf } from '#lib/server/satellite-live.ts';
import { familySatellites } from '#lib/server/satellites.ts';

/**
 * Altavoces through the satellites (#751, phase 1): each says what its snapserver plays when it
 * changes, and at least every minute (satellite/src/snapcast-control.ts); the last of each is kept
 * here. Orders go to one of them like the plugs' tasks: in its notices, answered back. In memory,
 * as those: a restart only waits for their next word.
 */

/** Older than this, not believed: it says it every minute. */
export const FRESH_MS = 3 * 60_000;

export interface SatelliteSpeakers {
	satelliteId: string;
	snapserver: string;
	status: SnapStatus;
	at: number;
}

type NewOrder = SnapOrder extends infer T ? (T extends SnapOrder ? Omit<T, 'id'> : never) : never;

const KEY = Symbol.for('seilide.altavoces.satelites');
const globals = globalThis as unknown as Record<
	symbol,
	| {
			said: Map<string, SatelliteSpeakers & { familyId: string }>;
			tasks: ReturnType<typeof createSatelliteTasks<SnapOrder, SnapOrderResult>>;
	  }
	| undefined
>;
const kept = (globals[KEY] ??= {
	said: new Map(),
	tasks: createSatelliteTasks<SnapOrder, SnapOrderResult>(nudgeSatellite)
});

/** For /api/satelite/avisos: the orders it has to do. */
export const speakerOrdersFor = (satelliteId: string) => kept.tasks.pendingFor(satelliteId);
/** For /api/satelite/altavoces/orden: its answer, only to an order of its own. */
export const speakerOrderAnswered = kept.tasks.answer;

/** What a satellite says its snapserver plays now. */
export function speakersSaid(
	familyId: string,
	satelliteId: string,
	snapserver: string,
	status: SnapStatus,
	now = Date.now()
) {
	kept.said.set(satelliteId, { familyId, satelliteId, snapserver, status, at: now });
}

/**
 * What the family's speakers play, as the satellite that said it last tells it: one connected,
 * and not long ago. Null, none (no satellite, or none watching a snapserver): the house's way then.
 */
export async function satelliteSpeakers(
	familyId: string,
	now = Date.now()
): Promise<SatelliteSpeakers | null> {
	const ids = (await familySatellites(familyId)).map((s) => s.id);
	const { here } = presenceOf(ids);
	const fresh = here
		.map((id) => kept.said.get(id))
		.filter((s): s is SatelliteSpeakers & { familyId: string } =>
			Boolean(s && s.familyId === familyId && now - s.at < FRESH_MS)
		)
		.sort((a, b) => b.at - a.at);
	if (!fresh.length) return null;
	const { familyId: _, ...speakers } = fresh[0]!;
	return speakers;
}

/** An order on the family's snapserver, by the satellite that watches it: null, done; or why not. */
export async function orderSpeakers(familyId: string, order: NewOrder): Promise<string | null> {
	const by = await satelliteSpeakers(familyId);
	if (!by) return 'Ningún satélite está mirando los altavoces';
	try {
		const result = await kept.tasks.ask(by.satelliteId, order);
		return result.problem ?? null;
	} catch (err) {
		if (err instanceof SatelliteSilent) return 'El satélite no contesta';
		throw err;
	}
}
