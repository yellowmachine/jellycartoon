import { asc, eq } from 'drizzle-orm';
import { localDay } from 'comun/agenda.ts';
import { doseText } from 'comun/medication.ts';
import { agendaPeople } from '#lib/server/agenda/agenda.ts';
import { healthCard, familyMember, familyPerson, kidGuardian } from '#lib/server/db/schema.ts';
import { kmsOn, openFor, sealFor } from '#lib/server/family-secret.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { listMedication } from '#lib/server/medication.ts';
import type { HealthCard } from '#lib/health.ts';

/**
 * The family's «Fichas de salud» (#797). Who sees and changes each is Postgres's to say
 * (health.schema.ts); here, only which ones to offer to fill in. Never to the AI, the voice nor the
 * log.
 */

/** As Papeles: only with the KMS. */
export const healthReady = () => kmsOn;

export interface PersonHealth {
	personId: string;
	name: string;
	emoji: string | null;
	color: string | null;
	/** The one looking. */
	me: boolean;
	/** They fill it in. */
	mayEdit: boolean;
	/** The rest of the grown-ups see it only if shared; false, all of them care for them. */
	canShare: boolean;
	shared: boolean;
	updatedAt: Date | null;
	/** `unread`: there is one, and it cannot be opened now. */
	card: HealthCard | 'unread' | null;
	/** What they take now, from Medicación. */
	medication: string[];
}

/** Those this person sees or may fill in, theirs first; `others`, the rest: with one or without. */
export async function healthCards(
	k: Kitchen
): Promise<{ people: PersonHealth[]; others: string[] }> {
	const me = k.userId;
	if (!me) return { people: [], others: [] };
	const everyone = await agendaPeople(k);
	const { cards, accounts, guardians } = await k.run(async (tx) => ({
		cards: await tx.select().from(healthCard),
		accounts: await tx
			.select({ id: familyPerson.id, userId: familyPerson.userId, role: familyMember.role })
			.from(familyPerson)
			.leftJoin(familyMember, eq(familyMember.userId, familyPerson.userId))
			.orderBy(asc(familyPerson.id)),
		guardians: await tx.select().from(kidGuardian)
	}));
	const adult = accounts.some((a) => a.userId === me && a.role !== 'peque');
	const people: PersonHealth[] = [];
	const others: string[] = [];
	for (const p of everyone) {
		const account = accounts.find((a) => String(a.id) === p.id);
		if (!account) continue;
		const itsAdults = guardians.filter((g) => g.kidId === account.userId);
		const cared = !account.userId || account.role === 'peque';
		const mine = account.userId === me;
		const mayEdit =
			adult && (cared ? !itsAdults.length || itsAdults.some((g) => g.guardianId === me) : mine);
		const row = cards.find((c) => c.personId === account.id);
		if (!row && !mayEdit && !mine) {
			others.push(p.name);
			continue;
		}
		const card = row ? await read(k, row.card) : null;
		people.push({
			personId: p.id,
			name: p.name,
			emoji: p.emoji,
			color: p.color,
			me: mine,
			mayEdit,
			canShare: !cared || itsAdults.length > 0,
			shared: row?.shared ?? false,
			updatedAt: row?.updatedAt ?? null,
			card,
			medication: row ? await takenNow(k, account.id) : []
		});
	}
	return { people: people.sort((a, b) => Number(b.me) - Number(a.me)), others };
}

async function read(k: Kitchen, sealed: string): Promise<HealthCard | 'unread'> {
	const open = await openFor(k.familyId, sealed);
	return open === null ? 'unread' : (JSON.parse(open) as HealthCard);
}

/** «Ibuprofeno, 5 ml · 9:00, 21:00», of what has not ended. */
async function takenNow(k: Kitchen, personId: number) {
	const today = localDay();
	return (await listMedication(k, personId))
		.filter((m) => m.startDay <= today && (!m.endDay || m.endDay >= today))
		.map((m) => `${doseText(m)} · ${m.times.join(', ')}`);
}

/** Kept, the first time with their consent. What went wrong, for people. */
export async function saveHealth(
	k: Kitchen,
	personId: number,
	card: HealthCard,
	{ shared, consent }: { shared: boolean; consent: boolean }
): Promise<string | null> {
	if (!healthReady()) return 'Las fichas de salud no están disponibles';
	const { people } = await healthCards(k);
	const person = people.find((p) => p.personId === String(personId));
	if (!person?.mayEdit) return 'Esa ficha no la puedes cambiar tú';
	// It would be lost under what is written without having seen it.
	if (person.card === 'unread')
		return 'Ahora no se puede leer la que hay: prueba dentro de un rato';
	if (!person.card && !consent) return 'Falta marcar que quieres guardar estos datos';
	const sealed = await sealFor(k.familyId, JSON.stringify(card));
	const set = { card: sealed, shared: shared && person.canShare, updatedAt: new Date() };
	await k.run((tx) =>
		tx
			.insert(healthCard)
			.values({ familyId: k.familyId, personId, consentBy: k.userId, ...set })
			.onConflictDoUpdate({ target: healthCard.personId, set })
	);
	return null;
}

/** Gone, not hidden. False if it was not theirs to delete. */
export async function deleteHealth(k: Kitchen, personId: number) {
	const gone = await k.run((tx) =>
		tx
			.delete(healthCard)
			.where(eq(healthCard.personId, personId))
			.returning({ id: healthCard.personId })
	);
	return gone.length > 0;
}
