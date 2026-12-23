import { and, eq, isNotNull, ne, or } from 'drizzle-orm';
import { localDay } from 'comun/agenda.ts';
import { car, familyMember } from '#lib/server/db/schema.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { tell } from '#lib/server/inbox.ts';
import { addMonths, carDues, DUE_LINK, dueNotice, stageToTell, type CarDue } from '#lib/due.ts';

/** A car's insurance and its ITV about to run out (#798): told to every grown-up, by due.ts. */

/** The dates written, of all the family's cars. */
const written = (k: Kitchen) =>
	k.run((tx) =>
		tx
			.select({
				id: car.id,
				name: car.name,
				insurance: { insuredUntil: car.insuredUntil, itvUntil: car.itvUntil }
			})
			.from(car)
			.where(or(isNotNull(car.insuredUntil), isNotNull(car.itvUntil)))
	);

/** Those that run out from `from` to `to`: the Agenda's. */
export const duesBetween = async (k: Kitchen, from: string, to: string) =>
	carDues(await written(k)).filter((d) => d.until >= from && d.until <= to);

/** Once a day (scheduler.ts): each stage of each date, once, though the server starts again. */
export async function sendCarDues(k: Kitchen, today = localDay()) {
	for (const due of carDues(await written(k))) {
		if (!(await claim(k, due, today))) continue;
		const adults = await k.run((tx) =>
			tx
				.select({ id: familyMember.userId })
				.from(familyMember)
				.where(ne(familyMember.role, 'peque'))
		);
		await tell(
			k.familyId,
			adults.map((a) => a.id),
			{
				kind: 'coche',
				...dueNotice(due, today),
				tag: `coche-${due.kind}-${due.carId}`,
				url: DUE_LINK,
				ttl: 24 * 3600
			}
		);
		console.info(`[coches] Aviso de vencimiento`, { carId: due.carId, kind: due.kind });
	}
}

/** Marked as told before telling it, with its row locked: whether it was to be told. */
const claim = (k: Kitchen, { carId, kind, until }: CarDue, today: string) =>
	k.run(async (tx) => {
		const [row] = await tx
			.select({ told: car.dueTold })
			.from(car)
			.where(eq(car.id, carId))
			.for('update');
		if (!row) return false;
		const stage = stageToTell(kind, until, row.told[kind], today);
		if (stage === null) return false;
		await tx
			.update(car)
			.set({ dueTold: { ...row.told, [kind]: { until, stage } } })
			.where(eq(car.id, carId));
		return true;
	});

/**
 * «Ya está renovado»: the insurance, a year more. Only if it still ends on `until`: touched twice,
 * or by two people, one year.
 */
export async function renewInsurance(k: Kitchen, carId: number, until: string) {
	await k.run((tx) =>
		tx
			.update(car)
			.set({ insuredUntil: addMonths(until, 12) })
			.where(and(eq(car.id, carId), eq(car.insuredUntil, until)))
	);
}

/** The ITV passed: until when, as its sticker says. */
export async function setItv(k: Kitchen, carId: number, until: string) {
	await k.run((tx) => tx.update(car).set({ itvUntil: until }).where(eq(car.id, carId)));
}
