import { isDay } from 'comun/expenses.ts';
import { isCallable } from '#lib/sim-number.ts';

/**
 * «Ficha de salud» (#797), in Emergencias: what to read to a doctor or to the 112 of someone else
 * of the family. Not a medical history. Its medication is Agenda → Medicación's, not written here.
 */
export interface HealthCard {
	allergies: string | null;
	/** What changes how they are treated: diabetes, epilepsy, anticoagulants, a pacemaker… */
	conditions: string | null;
	born: string | null;
	/** Kilos, and the day they were noted: a child's doses go by it. */
	weight: number | null;
	weightDay: string | null;
	contactName: string | null;
	contactPhone: string | null;
	/** The health card's number. */
	cardNumber: string | null;
	blood: string | null;
}

export const BLOOD_TYPES = ['0−', '0+', 'A−', 'A+', 'B−', 'B+', 'AB−', 'AB+'] as const;
export const MAX_HEALTH_TEXT = 500;
export const MAX_HEALTH_LINE = 60;

/** The form's card, or what is wrong with it. `today`, the family's. */
export function parseHealth(form: FormData, today: string): HealthCard | { problem: string } {
	const raw = (key: string) => String(form.get(key) ?? '').trim();
	const line = (key: string) => raw(key).replace(/\s+/g, ' ').slice(0, MAX_HEALTH_LINE) || null;
	const text = (key: string) => raw(key).slice(0, MAX_HEALTH_TEXT) || null;
	const born = raw('born') || null;
	if (born && (!isDay(born) || born > today)) return { problem: 'Fecha de nacimiento no válida' };
	const kilos = raw('weight').replace(',', '.');
	const weight = kilos ? Math.round(Number(kilos) * 10) / 10 : null;
	if (weight !== null && !(weight > 0 && weight <= 400)) return { problem: 'Peso no válido' };
	const day = raw('weightDay') || today;
	if (weight !== null && (!isDay(day) || day > today))
		return { problem: 'Fecha del peso no válida' };
	const contactPhone = line('contactPhone');
	if (contactPhone && !isCallable(contactPhone))
		return { problem: 'Ese teléfono no parece un número' };
	const blood = raw('blood') || null;
	if (blood && !(BLOOD_TYPES as readonly string[]).includes(blood))
		return { problem: 'Grupo sanguíneo no válido' };
	const card: HealthCard = {
		allergies: text('allergies'),
		conditions: text('conditions'),
		born,
		weight,
		weightDay: weight === null ? null : day,
		contactName: line('contactName'),
		contactPhone,
		cardNumber: line('cardNumber'),
		blood
	};
	if (Object.values(card).every((v) => v === null))
		return { problem: 'Está vacía: rellena algo o, si ya no la quieres, bórrala' };
	return card;
}

/** «8 años», «7 meses»: what they ask for. */
export function ageText(born: string, today: string) {
	const [y, m, d] = born.split('-').map(Number) as [number, number, number];
	const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
	const months = (ty - y) * 12 + tm - m - (td < d ? 1 : 0);
	if (months < 1) return 'menos de un mes';
	if (months < 24) return months === 1 ? '1 mes' : `${months} meses`;
	return `${Math.floor(months / 12)} años`;
}

/** What each field of the phone's own card takes: one to copy each. */
export const toCopy = (card: HealthCard, medication: string[]) =>
	[
		{ label: 'Alergias', text: card.allergies },
		{ label: 'Enfermedades', text: card.conditions },
		{ label: 'Medicación', text: medication.join('\n') || null },
		{ label: 'Grupo sanguíneo', text: card.blood }
	].filter((f): f is { label: string; text: string } => f.text !== null);
