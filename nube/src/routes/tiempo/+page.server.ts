import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { kitchenOf } from '#lib/server/fridge.ts';
import { weekWeather } from '#lib/server/home.ts';
import { findPlacesFor } from '#lib/server/places.ts';
import { lookedAtWeather, placesByWeatherUse } from '#lib/server/trips/place-use.ts';
import { findByName } from 'comun/saved-places.ts';
import { placeName } from 'comun/weather.ts';

/** A point in the address: «37.64844,-2.07686». */
function pointOf(value: string | null) {
	const m = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(value ?? '');
	if (!m) return null;
	const [lat, lon] = [Number(m[1]), Number(m[2])];
	return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/**
 * El tiempo: the next 7 days where the family lives, hour by hour, from Open-Meteo (the home page's
 * days lead here). `?dia=YYYY-MM-DD`, the day shown (today). Somewhere else, for a trip:
 * `?sitio=Granada`, the first place found by that name (the others offered), or `?lugar=lat,lon`
 * with `&nombre=`, one chosen (from those, or one of their places kept in Viajes: the most looked at
 * first, place-use.ts). One of theirs searched by its name goes to it, as its chip, and counts.
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const k = await kitchenOf(locals.user!.id);
	const asked = (url.searchParams.get('sitio') ?? '').trim().slice(0, 100);
	const point = pointOf(url.searchParams.get('lugar'));
	const saved = await placesByWeatherUse(k).catch(() => []);
	const mine = asked && !point ? findByName(saved, asked) : null;
	if (mine) {
		await lookedAtWeather(k, mine.id).catch(() => {});
		redirect(
			303,
			`?${new URLSearchParams({ lugar: `${mine.lat.toFixed(5)},${mine.lon.toFixed(5)}`, nombre: mine.name })}`
		);
	}
	const found = asked && !point ? await findPlacesFor(k, asked, 5).catch(() => []) : [];
	const elsewhere = point
		? { ...point, name: (url.searchParams.get('nombre') ?? '').slice(0, 120) || 'Ese sitio' }
		: found[0]
			? { lat: found[0].lat, lon: found[0].lon, name: placeName(found[0]) }
			: null;
	const { place, week } = await weekWeather(k, elsewhere);
	const day =
		week?.days.find((d) => d.day === url.searchParams.get('dia'))?.day ??
		week?.days[0]?.day ??
		null;
	// This hour where they live (Open-Meteo's hours are Spain's), `YYYY-MM-DDTHH`: today from it on.
	const now = new Date()
		.toLocaleString('sv-SE', { timeZone: 'Europe/Madrid', hour12: false })
		.replace(' ', 'T')
		.slice(0, 13);
	return {
		place,
		week,
		day,
		now,
		/** Somewhere else than home: «Casa» takes back. */
		away: Boolean(elsewhere),
		/** Searched and not found. */
		notFound: Boolean(asked && !point && !found.length),
		/** The other places by that name, to choose. */
		others: found.slice(1).map((p) => ({ name: placeName(p), lat: p.lat, lon: p.lon })),
		/** Their places kept in Viajes, one tap away: the most looked at first. */
		saved
	};
};
