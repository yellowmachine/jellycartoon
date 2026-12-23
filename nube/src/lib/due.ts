import { addDays, daysBetween } from 'comun/agenda.ts';

/**
 * What runs out on a day (#798): a car's insurance and its ITV; the papers of #384 could be next.
 * By rules, from the date written in its place: nothing is kept in the Agenda.
 */

export type DueKind = 'insurance' | 'itv';

/** The days before it is told, the furthest first. */
export const DUE_STAGES: Record<DueKind, readonly number[]> = {
	// Time to compare, and to tell the insurer in writing a month before (NOT_RENEWING_MONTHS).
	insurance: [45, 7],
	// Time to get an appointment.
	itv: [30, 7]
};

/** What was told last of one: the date it was for, and which of its stages. */
export type DueTold = { until: string; stage: number };

export interface CarDue {
	carId: number;
	name: string;
	kind: DueKind;
	/** Its last day, `2027-03-14`. */
	until: string;
}

/**
 * A month before its end, at least, whoever has it must tell the insurer in writing that they do
 * not renew it: Ley 50/1980, de Contrato de Seguro, art. 22.2 (BOE-A-1980-22501, 2026-12-23).
 */
const NOT_RENEWING_MONTHS = 1;

/** `day` some months later (or before): the last of the month if it has no such day. */
export function addMonths(day: string, by: number) {
	const [y, m, d] = day.split('-').map(Number) as [number, number, number];
	const last = new Date(Date.UTC(y, m + by, 0));
	return `${last.toISOString().slice(0, 8)}${String(Math.min(d, last.getUTCDate())).padStart(2, '0')}`;
}

/** The dates written of these cars, the nearest first. */
export const carDues = (
	cars: {
		id: number;
		name: string;
		insurance: { insuredUntil: string | null; itvUntil: string | null };
	}[]
): CarDue[] =>
	cars
		.flatMap(({ id: carId, name, insurance: i }): CarDue[] => [
			...(i.insuredUntil
				? [{ carId, name, kind: 'insurance' as const, until: i.insuredUntil }]
				: []),
			...(i.itvUntil ? [{ carId, name, kind: 'itv' as const, until: i.itvUntil }] : [])
		])
		.sort((a, b) => a.until.localeCompare(b.until));

/** Over, or near enough to be told: shown with the car, to put the next date. */
export const isNear = (d: Pick<CarDue, 'kind' | 'until'>, today: string) =>
	d.until <= addDays(today, DUE_STAGES[d.kind][0]!);

/** The stage to tell today, or null: told already (or a nearer one), too early, or over. */
export function stageToTell(
	kind: DueKind,
	until: string,
	told: DueTold | undefined,
	today: string
): number | null {
	const left = daysBetween(today, until);
	if (left < 0) return null;
	const stage = DUE_STAGES[kind].findLast((s) => left <= s);
	if (stage === undefined) return null;
	return told?.until === until && told.stage <= stage ? null : stage;
}

/** «14 de marzo de 2027». */
export const dueDay = (day: string) =>
	new Date(`${day}T12:00:00Z`).toLocaleDateString('es-ES', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	});

const what = (kind: DueKind) => (kind === 'insurance' ? 'el seguro' : 'la ITV');

/** «Vence el seguro de El Seat»: its line in the Agenda. */
export const dueTitle = (d: CarDue) => `Vence ${what(d.kind)} de ${d.name}`;

/** «El seguro vence el 14 de marzo de 2027», «La ITV venció el…»: beside its car. */
export const dueLine = (d: CarDue, today: string) =>
	`${d.kind === 'insurance' ? 'El seguro' : 'La ITV'} ${d.until < today ? 'venció' : 'vence'} el ${dueDay(d.until)}`;

/** The notice, told `today`. */
export function dueNotice(d: CarDue, today: string) {
	const left = daysBetween(today, d.until);
	const when = left === 0 ? 'hoy' : left === 1 ? 'mañana' : `en ${left} días`;
	const tellBy = addMonths(d.until, -NOT_RENEWING_MONTHS);
	const todo =
		d.kind === 'itv'
			? 'Pide cita si no la tienes.'
			: today <= tellBy
				? `Si no lo quieres renovar, avisa por escrito a la compañía como tarde el ${dueDay(tellBy)}.`
				: 'Comprueba que está renovado y pagado.';
	return {
		title: `🚗 ${dueTitle(d)} ${when}`,
		body: `El ${dueDay(d.until)}. ${todo}`
	};
}

/** Where its next date is put. */
export const DUE_LINK = '/ajustes?seccion=familia#coches';
