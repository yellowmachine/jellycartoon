import type { AssistedCar } from '#lib/cars.ts';

/**
 * «Asistencia» with no network (#794): the cars with a number to call, kept in this browser each
 * time Carretera opens with the server's. Not in its kept page (offline-pages.ts), made once per
 * version: a number changed since would be the old one. Whose they are, with them: another person
 * on this device does not get them.
 */
const KEY = 'nube:asistencia';

export function keepAssisted(userId: string, cars: AssistedCar[]) {
	try {
		localStorage.setItem(KEY, JSON.stringify({ userId, cars }));
	} catch {
		// Private window: only with network.
	}
}

export function keptAssisted(userId: string): AssistedCar[] {
	try {
		const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null');
		return kept?.userId === userId && Array.isArray(kept.cars) ? kept.cars : [];
	} catch {
		return [];
	}
}
