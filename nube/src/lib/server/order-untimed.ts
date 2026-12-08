/** What an order says of its records, and what it leaves out before doing it (#711). */
import type { PlannedEffect, Rec } from '#lib/pizca/run.ts';
import { dayName } from 'comun/agenda.ts';

/**
 * «Dentista, jueves 10 17:30»; one that repeats, «Natación, lunes 7 17:00 y las siguientes»: its
 * reminder is the event's, for every time (Preguntar's AI took it for that one only, 2026-12-06).
 */
export const labelOf = (r: Rec) =>
	r.record === 'plug'
		? String(r.fields.name)
		: `${String(r.fields.title)}, ${dayName(String(r.fields.day))}${r.fields.time ? ` ${String(r.fields.time)}` : ''}${r.fields.repeats ? ' y las siguientes' : ''}`;

/**
 * An hour before needs a time: the events without one taken out of a «remind» before it is done or
 * offered, and said with what may be done instead (the voice tried them and said «Hecho» while
 * nothing was set, 2026-12-08). What was left out, in words.
 */
export function withoutUntimed(effects: PlannedEffect[]): {
	effects: PlannedEffect[];
	skipped: string[];
} {
	const skipped: string[] = [];
	const kept: PlannedEffect[] = [];
	for (const e of effects) {
		const untimed =
			e.effect === 'remind' && e.args.value === 'hour_before'
				? e.targets.filter((t) => t.record === 'event' && !t.fields.time)
				: [];
		if (untimed.length) {
			const one = untimed.length === 1;
			skipped.push(
				`${untimed.map((t) => `«${labelOf(t)}»`).join(', ')} ${one ? 'no tiene' : 'no tienen'} hora: ahí no puedo poner el aviso de una hora antes; puedo avisar el día antes, o ${one ? 'dime a qué hora es' : 'dime a qué hora son'}`
			);
		}
		const targets = e.targets.filter((t) => !untimed.includes(t));
		if (targets.length || !e.targets.length) kept.push({ ...e, targets });
	}
	return { effects: kept, skipped };
}
