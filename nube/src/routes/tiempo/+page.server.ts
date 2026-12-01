import type { PageServerLoad } from './$types';
import { kitchenOf } from '#lib/server/fridge.ts';
import { weekWeather } from '#lib/server/home.ts';

/**
 * El tiempo: the next 7 days where the family lives, hour by hour, from Open-Meteo (the home page's
 * days lead here). `?dia=YYYY-MM-DD`, the day shown (today).
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const { place, week } = await weekWeather(await kitchenOf(locals.user!.id));
	const asked = url.searchParams.get('dia');
	const day = week?.days.find((d) => d.day === asked)?.day ?? week?.days[0]?.day ?? null;
	// This hour where they live (Open-Meteo's hours are Spain's), `YYYY-MM-DDTHH`: today from it on.
	const now = new Date()
		.toLocaleString('sv-SE', { timeZone: 'Europe/Madrid', hour12: false })
		.replace(' ', 'T')
		.slice(0, 13);
	return { place, week, day, now };
};
