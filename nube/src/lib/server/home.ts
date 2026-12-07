import { addDays, dayEvents, localDay, type Occurrence } from 'comun/agenda.ts';
import { ringsToday } from 'comun/alarms.ts';
import {
	placeName,
	type Place,
	weatherGlance,
	weatherWeek,
	type WeatherGlance,
	type WeatherWeek
} from 'comun/weather.ts';
import { agendaBetween, familyPeople, personOf } from './agenda/agenda.ts';
import { listAlarms } from './alarms/alarms.ts';
import { familyPlace, openRouterKey } from './family-settings.ts';
import { fridgeState, type Kitchen } from './fridge.ts';
import { listInbox } from './inbox-store.ts';
import { pendingDosesOf } from './medication.ts';

/**
 * Seilide's home page with a session: what there is today in the family at a glance, on the phone.
 * Today's doses still to take (#308), theirs and their children's; the fridge (its post-its and the
 * list, with today's agenda), tomorrow's, the alarms and timers that ring today, the weather where they live (if said) with the next days, and the first steps of a new family.
 */

/** Open-Meteo's, kept a while for each place: the home page is opened often. */
const WEATHER_MS = 20 * 60_000;
const weathers = new Map<string, { at: number; glance: Promise<WeatherGlance | null> }>();

function weatherAt(lat: number, lon: number) {
	const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
	const kept = weathers.get(key);
	if (kept && Date.now() - kept.at < WEATHER_MS) return kept.glance;
	const glance = weatherGlance(lat, lon).catch((error) => {
		console.warn('[portada] Sin el tiempo', String(error));
		weathers.delete(key);
		return null;
	});
	weathers.set(key, { at: Date.now(), glance });
	return glance;
}

/** The weather where the family lives; null without «Dónde vivís» or if Open-Meteo fails. */
export async function homeWeather(k: Kitchen) {
	const place = await familyPlace(k);
	if (!place) return null;
	const glance = await weatherAt(place.lat, place.lon);
	return glance && { ...glance, place: place.name || placeName(place) };
}

const weeks = new Map<string, { at: number; week: Promise<WeatherWeek | null> }>();

/**
 * The next 7 days hour by hour where the family lives (/tiempo), kept as the home page's; `place`
 * null without «Dónde vivís», `week` null if Open-Meteo fails.
 */
export async function weekWeather(
	k: Kitchen,
	/** Another place than home (/tiempo, for a trip): its point and name. */
	elsewhere: { lat: number; lon: number; name: string } | null = null
) {
	const place = elsewhere ?? (await familyPlace(k));
	if (!place) return { place: null, week: null };
	const key = `${place.lat.toFixed(2)},${place.lon.toFixed(2)}`;
	let kept = weeks.get(key);
	if (!kept || Date.now() - kept.at >= WEATHER_MS) {
		const week = weatherWeek(place.lat, place.lon).catch((error) => {
			console.warn('[tiempo] Sin la semana', String(error));
			weeks.delete(key);
			return null;
		});
		kept = { at: Date.now(), week };
		weeks.set(key, kept);
	}
	return {
		place: elsewhere ? elsewhere.name : place.name || placeName(place as Place),
		week: await kept.week
	};
}

export async function homeOf(k: Kitchen, userId: string, admin: boolean) {
	const tomorrow = addDays(localDay(), 1);
	const me = await personOf(k, userId);
	const [doses, fridge, later, alarms, key, people] = await Promise.all([
		pendingDosesOf(k, userId),
		fridgeState(k),
		agendaBetween(k, tomorrow, tomorrow),
		listAlarms(k, me),
		admin ? openRouterKey(k) : null,
		admin ? familyPeople(k) : []
	]);
	return {
		/** Their person: their own doses go without their name. */
		me,
		doses,
		fridge,
		tomorrow: dayEvents(later.occurrences, tomorrow) as Occurrence[],
		alarms: alarms.filter((a) => ringsToday(a)),
		/** What a new family has yet to do that the server knows: only its administrator does them. */
		steps: admin ? { key: Boolean(key), invited: people.filter((p) => p.account).length > 1 } : null
	};
}

/** Their «Buzón» still unread (#331): how many, and the last few. */
export async function unreadInbox(k: Kitchen, userId: string) {
	const unread = (await listInbox(k, userId)).filter((n) => !n.readAt);
	return { count: unread.length, latest: unread.slice(0, 3) };
}
