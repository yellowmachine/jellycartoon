import type { FamilyNumbers } from '#lib/emergency.ts';

/**
 * The family's numbers in Emergencias, on this device (#794): asked each time the app opens and in
 * the page, and kept in this browser, so that they are there with no network even if the page was
 * never opened. Whose they are, with them: another account on this device does not get them.
 */
const KEY = 'nube:emergencias';

export function keptNumbers(userId: string): FamilyNumbers | null {
	try {
		const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null');
		return kept?.userId === userId && Array.isArray(kept.contacts) && Array.isArray(kept.cars)
			? { contacts: kept.contacts, cars: kept.cars }
			: null;
	} catch {
		return null;
	}
}

/** The server's, now kept; null if it does not answer. */
export async function freshNumbers(userId: string): Promise<FamilyNumbers | null> {
	const res = await fetch('/api/emergencias').catch(() => null);
	if (!res?.ok || res.redirected) return null;
	const numbers = (await res.json().catch(() => null)) as FamilyNumbers | null;
	if (!numbers) return null;
	try {
		localStorage.setItem(KEY, JSON.stringify({ userId, ...numbers }));
	} catch {
		// Private window: only with network.
	}
	return numbers;
}
