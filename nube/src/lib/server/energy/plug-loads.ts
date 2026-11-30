import { and, asc, eq, gte, isNull, ne, or } from 'drizzle-orm';
import { plug, plugEnergy, plugSchedule } from '../db/schema.ts';
import { withFamily } from '../family.ts';
import type { Kitchen } from '../fridge.ts';
import { isSensorDevice } from '../plugs/shelly.ts';
import {
	defaultLoad,
	inValley,
	LEARN_DAYS,
	learnLoad,
	proposal,
	type LearnedLoad,
	type PlugLoad,
	type Proposal
} from '#lib/plug-load.ts';
import { scheduleText } from '#lib/plug-schedules.ts';
import type { PlugKind } from '#lib/plugs.ts';

/**
 * The family's plugs for Energía → Simulación: what each has used (plug_energy, the last year),
 * learned (plug-load.ts), with how it can be moved and when it would go.
 */

/** A year and a bit: each month of the year once, and the bills' days. */
const YEAR_MS = 400 * 86_400_000;

export interface PlugLoadView {
	id: string;
	name: string;
	kind: PlugKind;
	/** As the family said; null, by its kind. */
	chosen: PlugLoad | null;
	load: PlugLoad;
	learned: LearnedLoad | null;
	/** Fewer than LEARN_DAYS days: shown, not moved. */
	learning: boolean;
	/** kWh a year at this pace, and how much of it is in valle already (0 to 1). */
	yearKwh: number;
	inValley: number;
	proposal: Proposal;
	/** Its schedules now, as said: a new one may be one more. */
	schedules: string[];
	locked: boolean;
}

export async function plugLoadsOf(k: Kitchen): Promise<PlugLoadView[]> {
	const since = new Date(Date.now() - YEAR_MS);
	const { plugs, hours, schedules } = await k.run(async (tx) => ({
		plugs: await tx
			.select({
				id: plug.id,
				name: plug.name,
				kind: plug.kind,
				load: plug.load,
				deviceId: plug.deviceId,
				lastSeenAt: plug.lastSeenAt,
				locked: plug.locked
			})
			.from(plug)
			.orderBy(asc(plug.createdAt)),
		hours: await tx
			.select({ plugId: plugEnergy.plugId, at: plugEnergy.hour, wh: plugEnergy.wh })
			.from(plugEnergy)
			.where(
				and(
					gte(plugEnergy.hour, since),
					or(isNull(plugEnergy.mark), ne(plugEnergy.mark, 'sin_dato'))
				)
			),
		schedules: await tx
			.select({
				plugId: plugSchedule.plugId,
				days: plugSchedule.days,
				start: plugSchedule.start,
				end: plugSchedule.end
			})
			.from(plugSchedule)
			.orderBy(asc(plugSchedule.start))
	}));
	const byPlug = Map.groupBy(hours, (h) => h.plugId);
	return (
		plugs
			// Sensors (#508) use nothing.
			.filter((p) => !isSensorDevice(p.deviceId))
			.map((p) => {
				const load = p.load ?? defaultLoad(p.kind);
				const learned = learnLoad(byPlug.get(p.id) ?? [], p.lastSeenAt);
				const day = learned ? learned.overall.P1 + learned.overall.P2 + learned.overall.P3 : 0;
				return {
					id: p.id,
					name: p.name,
					kind: p.kind,
					chosen: p.load,
					load,
					learned,
					learning: !learned || learned.days < LEARN_DAYS,
					yearKwh: day * 365,
					inValley: learned ? inValley(learned) : 0,
					proposal: learned ? proposal(learned, load) : null,
					schedules: schedules.filter((s) => s.plugId === p.id).map((s) => scheduleText(s)),
					locked: p.locked
				};
			})
	);
}

/** How it can be moved, as the family says (null: by its kind). False if it is not the family's. */
export async function setPlugLoad(userId: string, id: string, load: PlugLoad | null) {
	const rows = await withFamily(userId, (tx) =>
		tx.update(plug).set({ load }).where(eq(plug.id, id)).returning({ id: plug.id })
	);
	return rows.length > 0;
}
