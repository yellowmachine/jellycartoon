import { forecast, type Place } from 'comun/weather.ts';

/**
 * The weather at home, with every order said at home (a satellite, Hablar): it is what the voice is
 * asked most, and with it there it answers in one round instead of two (asked and then said), and
 * also what hangs on it («¿pongo hoy la lavadora?»). Open-Meteo's, kept a while: one request per
 * place every quarter of an hour at most, however many orders. Failing, none: then `get_weather`.
 */

/** As long as it is kept. */
const KEPT_MS = 15 * 60_000;
/** As long as it is waited for, with each order: it must not hold it up. */
const WAIT_MS = 1_500;

const kept = new Map<string, { at: number; text: string }>();

export async function homeWeather(home: Place | null): Promise<string | null> {
	if (!home) return null;
	const key = `${home.lat.toFixed(3)},${home.lon.toFixed(3)}`;
	const saved = kept.get(key);
	if (saved && Date.now() - saved.at < KEPT_MS) return saved.text;
	try {
		const text = await Promise.race([
			forecast(home.lat, home.lon),
			new Promise<never>((_, reject) =>
				setTimeout(() => reject(new Error('tarda demasiado')), WAIT_MS)
			)
		]);
		kept.set(key, { at: Date.now(), text });
		return text;
	} catch (err) {
		console.warn('[tiempo] Sin el tiempo de casa para la voz', String(err));
		return saved?.text ?? null;
	}
}
