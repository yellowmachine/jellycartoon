import { isDay, isTime, localDay } from 'comun/agenda.ts';
import type { LngLat } from 'comun/road.ts';
import { fold } from 'comun/music.ts';
import { findByName } from 'comun/saved-places.ts';
import { personOf } from '#lib/server/agenda/agenda.ts';
import { familyPlace } from '#lib/server/family-settings.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { orsFor } from '#lib/server/road/ors.ts';
import { MAX_TRIP_NAME } from '#lib/planned-trips.ts';
import { tripWhen, type TripCard, type TripPlace } from '#lib/trip-card.ts';
import { listSavedPlaces } from './places.ts';
import { addLeg, deleteTrip, saveTrip } from './planned.ts';

/**
 * One of their kept places by its name. Said by them («la casa de mis tíos» → «Casa de mis tíos»),
 * matched as the road mode and the weather do (findByName); `exact`, only that very name: their
 * «Casa», where a trip sets off, is never «Casa del pueblo».
 */
async function keptPlace(k: Kitchen, said: string, exact = false): Promise<TripPlace | null> {
	const saved = await listSavedPlaces(k);
	const wanted = fold(said).trim();
	const kept = exact ? saved.find((p) => fold(p.name).trim() === wanted) : findByName(saved, said);
	return kept ? { name: kept.name, at: kept.at, address: kept.address } : null;
}

/** Where the family lives (Ajustes → Familia), as a point; null, not said. */
async function home(k: Kitchen): Promise<TripPlace | null> {
	const place = await familyPlace(k).catch(() => null);
	return place ? { name: 'Casa', at: [place.lon, place.lat], address: place.name } : null;
}

/**
 * Where they said, as a trip's stop: a kept place by its name, else the first found on the map,
 * near home. A string if it cannot be: why, for the AI.
 */
async function placeOf(k: Kitchen, said: string, near: LngLat | null) {
	const kept = await keptPlace(k, said);
	if (kept) return kept;
	try {
		const [found] = await orsFor(k).searchPlaces(said, near);
		if (!found)
			return `No encuentro «${said}» en el mapa: pregúntale por el sitio con más detalle (el pueblo, la calle).`;
		return { name: found.label.split(',')[0]!.trim(), at: found.at, address: found.label };
	} catch (err) {
		return orsFor(k).orsMessage(err, 'buscar el sitio');
	}
}

/**
 * `propose_trip`: the card, with the place found for where it goes and where it sets off from (their
 * «Casa», or where the family lives, unless said); nothing made.
 */
export async function proposeTrip(
	k: Kitchen,
	args: Record<string, unknown>
): Promise<{ result: string; card?: TripCard }> {
	const name = (typeof args.name === 'string' ? args.name : '')
		.trim()
		.replace(/\s+/g, ' ')
		.slice(0, MAX_TRIP_NAME);
	const to = typeof args.to === 'string' ? args.to.trim() : '';
	if (!name || !to) return { result: 'Falta el nombre del viaje o adónde va.' };
	if (!isDay(args.day) || !isTime(args.time))
		return { result: 'Falta el día (YYYY-MM-DD) o la hora de salida (HH:MM): pregúntalos.' };
	if (args.day < localDay()) return { result: 'Ese día ya ha pasado: pregúntale qué día es.' };
	const backSaid = isDay(args.back_day) || isTime(args.back_time);
	const back = backSaid
		? {
				day: isDay(args.back_day) ? args.back_day : args.day,
				time: isTime(args.back_time) ? args.back_time : null
			}
		: null;
	if (back && !back.time) return { result: 'Falta la hora de vuelta (HH:MM): pregúntala.' };
	if (back && `${back.day}T${back.time}` <= `${args.day}T${args.time}`)
		return { result: 'La vuelta es antes que la ida: pregúntale los días y las horas.' };
	const fromSaid = typeof args.from === 'string' ? args.from.trim() : '';
	const house = (await keptPlace(k, 'Casa', true)) ?? (await home(k));
	const from = fromSaid ? await placeOf(k, fromSaid, house?.at ?? null) : house;
	if (!from)
		return {
			result:
				'No sé desde dónde sale: no hay un sitio «Casa» guardado en Viajes ni dónde vive la familia (Ajustes → Familia). Pregúntale desde dónde.'
		};
	if (typeof from === 'string') return { result: from };
	const place = await placeOf(k, to, house?.at ?? from.at);
	if (typeof place === 'string') return { result: place };
	const card: TripCard = {
		kind: 'viaje',
		name,
		from,
		to: place,
		day: args.day,
		time: args.time,
		back: back ? { day: back.day, time: back.time! } : null,
		tripId: null
	};
	return {
		result: `Tarjeta enseñada: «${name}», de ${from.name} a ${place.name}${place.address ? ` (${place.address})` : ''}, ida ${tripWhen(card.day, card.time)}${card.back ? `, vuelta ${tripWhen(card.back.day, card.back.time)}` : ''}. Dile qué sitio has encontrado, por si no es ese. La persona lo crea con un toque: no digas que está creado.`,
		card
	};
}

/**
 * The card's trip made (once): who speaks goes; its legs with their way by car, and in the Agenda.
 * Its way not worked out, nothing is left. The card as it is now, or why not.
 */
export async function makeTripFromCard(k: Kitchen, card: TripCard) {
	if (card.tripId) return { card };
	const me = k.userId ? await personOf(k, k.userId) : null;
	const tripId = await saveTrip(k, {
		id: null,
		name: card.name,
		private: false,
		people: me ? [me] : []
	});
	if (tripId === null) return { problem: 'No se pudo crear el viaje.' };
	const stops = [
		{ name: card.from.name, at: card.from.at },
		{ name: card.to.name, at: card.to.at }
	];
	try {
		await addLeg(k, tripId, { day: card.day, time: card.time, stops });
		if (card.back)
			await addLeg(k, tripId, {
				day: card.back.day,
				time: card.back.time,
				stops: stops.toReversed()
			});
	} catch (err) {
		await deleteTrip(k, tripId);
		return { problem: orsFor(k).orsMessage(err, 'calcular la ruta') };
	}
	return { card: { ...card, tripId } };
}
