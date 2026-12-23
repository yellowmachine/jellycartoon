import type { LngLat } from 'comun/road.ts';
import { isDay } from 'comun/expenses.ts';
import { isCallable } from '#lib/sim-number.ts';

/**
 * «¿Dónde está el coche?» (#317), for the server and the pages: where a car is, from the end of
 * its last trip or a later «Aquí y ahora».
 */

export const MAX_CAR_NAME = 40;
export const MAX_CAR_NOTE = 120;

/** Where a car was left, and by whom. */
export type CarPlace = {
	at: LngLat;
	when: Date;
	/** Who left it there, by their name. */
	by: string | null;
	/** «Planta -2, plaza 47»: only from «Aquí y ahora». */
	note: string | null;
	/** From the end of a trip (not said by hand). */
	trip: boolean;
	/** The street it is in, on the home page, if it is known. */
	street?: string | null;
};

/** The car's insurance (#794), as written in Ajustes: whom to call, and what they ask for. */
export type CarInsurance = {
	plate: string | null;
	insurer: string | null;
	assistancePhone: string | null;
	policyNumber: string | null;
	/** Its last day, `2027-03-14`. */
	insuredUntil: string | null;
	/** The ITV's last day (#798). */
	itvUntil: string | null;
};

export type CarView = {
	id: number;
	name: string;
	place: CarPlace | null;
	insurance: CarInsurance;
};

/** One with someone to call. */
export type AssistedCar = { id: number; name: string; insurance: CarInsurance };

const MAX_PLATE = 15;
export const MAX_INSURANCE_TEXT = 60;

/** The form's insurance, or what is wrong with it. */
export function parseInsurance(form: FormData): CarInsurance | { problem: string } {
	const text = (name: string, max = MAX_INSURANCE_TEXT) =>
		String(form.get(name) ?? '')
			.trim()
			.replace(/\s+/g, ' ')
			.slice(0, max) || null;
	const assistancePhone = text('assistancePhone');
	if (assistancePhone && !isCallable(assistancePhone))
		return { problem: 'Ese teléfono de asistencia no parece un número' };
	const insuredUntil = text('insuredUntil');
	if (insuredUntil && !isDay(insuredUntil)) return { problem: 'Fecha del seguro no válida' };
	const itvUntil = text('itvUntil');
	if (itvUntil && !isDay(itvUntil)) return { problem: 'Fecha de la ITV no válida' };
	return {
		plate: text('plate', MAX_PLATE)?.toUpperCase() ?? null,
		insurer: text('insurer'),
		assistancePhone,
		policyNumber: text('policyNumber'),
		insuredUntil,
		itvUntil
	};
}

/** Those with someone to call, theirs first. */
export const withAssistance = (cars: CarView[], mine: number | null): AssistedCar[] =>
	cars
		.filter((c) => c.insurance.assistancePhone)
		.sort((a, b) => Number(b.id === mine) - Number(a.id === mine))
		.map(({ id, name, insurance }) => ({ id, name, insurance }));

/** «40.41680, -3.70380»: latitude first, as maps and the tow truck take it; about a metre. */
export const coordsText = ([lon, lat]: LngLat) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;

/** The later of the two: a trip after «Aquí y ahora» moved it, and the other way round. */
export function latestPlace(marked: CarPlace | null, trip: CarPlace | null) {
	if (!marked || !trip) return marked ?? trip;
	return trip.when > marked.when ? trip : marked;
}

/** A trip still being kept: its last position, this recent (the road mode sends every 30 s). */
const MOVING_MS = 2 * 60_000;

export const isMoving = (place: CarPlace, now: Date) =>
	place.trip && now.getTime() - new Date(place.when).getTime() < MOVING_MS;

const time = new Intl.DateTimeFormat('es', { timeStyle: 'short' });
const day = new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric', month: 'short' });

/** «Hace 5 min», «hace 3 h», «ayer a las 18:40», «el vie, 24 oct a las 9:15». */
export function agoText(when: Date, now: Date) {
	const minutes = Math.round((now.getTime() - when.getTime()) / 60_000);
	if (minutes < 1) return 'ahora mismo';
	if (minutes < 60) return `hace ${minutes} min`;
	if (minutes < 6 * 60) return `hace ${Math.round(minutes / 60)} h`;
	const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
	const days = Math.round((midnight(now) - midnight(when)) / 86_400_000);
	if (days === 0) return `hoy a las ${time.format(when)}`;
	if (days === 1) return `ayer a las ${time.format(when)}`;
	return `el ${day.format(when)} a las ${time.format(when)}`;
}

/** «Llévame»: Google Maps on foot to it, the app on the phone if it is there (its Maps URLs). */
export const walkTo = ([lon, lat]: LngLat) =>
	`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`;

/** Where this device is, for «Aquí y ahora»; what went wrong, for people, if not. */
export function whereAmI() {
	return new Promise<{ lon: number; lat: number; accuracy: number }>((resolve, reject) => {
		if (!('geolocation' in navigator))
			return reject(new Error('Este navegador no da la posición.'));
		navigator.geolocation.getCurrentPosition(
			({ coords }) =>
				resolve({
					lon: coords.longitude,
					lat: coords.latitude,
					accuracy: Math.round(coords.accuracy)
				}),
			(err) =>
				reject(
					new Error(
						err.code === err.PERMISSION_DENIED
							? 'Sin permiso para la posición: dalo en el navegador.'
							: 'No llega la posición del GPS: prueba otra vez, mejor al aire libre.'
					)
				),
			{ enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 }
		);
	});
}
