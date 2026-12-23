import { asc, count, eq } from 'drizzle-orm';
import { emergencyContact } from '#lib/server/db/schema.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { listCars } from '#lib/server/trips/cars.ts';
import { MAX_CONTACTS, type EmergencyContact, type FamilyNumbers } from '#lib/emergency.ts';

/** The family's numbers in Emergencias (#794): those it added, and each car's assistance. */
export async function familyNumbers(k: Kitchen): Promise<FamilyNumbers> {
	const [contacts, cars] = await Promise.all([
		k.run((tx) =>
			tx
				.select({
					id: emergencyContact.id,
					name: emergencyContact.name,
					phone: emergencyContact.phone,
					note: emergencyContact.note
				})
				.from(emergencyContact)
				.orderBy(asc(emergencyContact.name), asc(emergencyContact.id))
		),
		listCars(k)
	]);
	return {
		contacts,
		cars: cars.flatMap(({ name, insurance: i }) =>
			i.assistancePhone ? [{ name, insurer: i.insurer, phone: i.assistancePhone }] : []
		)
	};
}

/** A new one (no `id`), or changed. What went wrong, for people. */
export function saveContact(
	k: Kitchen,
	id: number | null,
	contact: Omit<EmergencyContact, 'id'>
): Promise<string | null> {
	return k.run(async (tx) => {
		if (id !== null) {
			const done = await tx
				.update(emergencyContact)
				.set(contact)
				.where(eq(emergencyContact.id, id))
				.returning({ id: emergencyContact.id });
			return done.length ? null : 'Ese teléfono ya no está';
		}
		const [{ many }] = await tx.select({ many: count() }).from(emergencyContact);
		if (many >= MAX_CONTACTS) return `Como mucho ${MAX_CONTACTS}: quita alguno antes`;
		await tx.insert(emergencyContact).values({ familyId: k.familyId, ...contact });
		return null;
	});
}

export async function deleteContact(k: Kitchen, id: number) {
	await k.run((tx) => tx.delete(emergencyContact).where(eq(emergencyContact.id, id)));
}
