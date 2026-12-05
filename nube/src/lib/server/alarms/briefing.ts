import { dayName, localDay, localTime } from 'comun/agenda.ts';
import { forecast } from 'comun/weather.ts';
import { accountsOf, agendaPeople, dayForVoice, toldOf } from '#lib/server/agenda/agenda.ts';
import { familyPlace, openRouterKey } from '#lib/server/family-settings.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { tell } from '#lib/server/inbox.ts';
import { completeJson } from '#lib/server/openrouter.ts';
import { sayOnSatellites } from '#lib/server/satellite-live.ts';
import { familySatellites } from '#lib/server/satellites.ts';
import { pickNews } from '#lib/server/voice/news.ts';
import { houseNews } from '#lib/server/voice/news-reader.ts';
import {
	BRIEFING_SYSTEM,
	briefingPrompt,
	plainBriefing,
	type BriefingFacts
} from './briefing-text.ts';

/**
 * An alarm's «buenos días» (#705): the time, today's weather, today's agenda and a few headlines,
 * written by the AI (plainly without it) and said where it rang: its satellite, every satellite if
 * it is the whole house's, or on the phones if there is none to say it. Of its person if it is one
 * person's (their agenda, their news reader; no news for a child), else of the house.
 */

interface Ringing {
	id: number;
	label: string;
	place: string;
	people: string[];
}

async function factsFor(k: Kitchen, people: string[]): Promise<BriefingFacts> {
	const now = new Date();
	const today = localDay(now);
	const all = await agendaPeople(k);
	const one = people.length === 1 ? all.find((p) => p.id === people[0]) : undefined;
	const [weather, agenda, headlines] = await Promise.all([
		familyPlace(k)
			.then((home) => (home ? forecast(home.lat, home.lon) : null))
			.catch(() => null),
		dayForVoice(k, today, one ? Number(one.id) : null).catch(() => []),
		(async () => {
			if (one?.kid) return [];
			const [userId] = one ? await accountsOf(k, [one.id]) : [];
			const items = await houseNews(k, userId ?? null).catch(() => null);
			return items ? pickNews(items, '').map((i) => `${i.title} (${i.source ?? 'sin medio'})`) : [];
		})()
	]);
	return {
		day: dayName(today, true),
		time: localTime(now),
		name: one?.name ?? null,
		weather,
		agenda,
		headlines
	};
}

/** Written by the AI with the family's key; plain if it has none or it does not answer. */
async function textFor(k: Kitchen, facts: BriefingFacts) {
	const apiKey = await openRouterKey(k);
	if (apiKey)
		try {
			const { text } = await completeJson<{ text: string }>({
				apiKey,
				label: 'Buenos días de una alarma',
				system: BRIEFING_SYSTEM,
				prompt: briefingPrompt(facts),
				name: 'buenos_dias',
				schema: {
					type: 'object',
					additionalProperties: false,
					required: ['text'],
					properties: { text: { type: 'string' } }
				},
				maxTokens: 500,
				timeoutMs: 20_000
			});
			if (text.trim()) return text.trim();
		} catch (error) {
			console.warn('[avisos] Buenos días sin IA', { error: String(error) });
		}
	return plainBriefing(facts);
}

export async function goodMorning(k: Kitchen, alarm: Ringing) {
	const facts = await factsFor(k, alarm.people);
	const text = await textFor(k, facts);
	const satellites = (await familySatellites(k.familyId)).map((s) => s.id);
	const at =
		alarm.place === 'casa'
			? satellites
			: satellites.filter((id) => alarm.place === `satelite:${id}`);
	console.info(`[avisos] Buenos días: «${alarm.label}»`, {
		id: alarm.id,
		satellites: at.length,
		letters: text.length
	});
	if (at.length) {
		sayOnSatellites(at, text, { tag: `buenos-dias-${alarm.id}` });
		return;
	}
	// No satellite to say it: on the phones, to read.
	await tell(k.familyId, await toldOf(k, alarm.people), {
		kind: 'alarma',
		title: '☀️ Buenos días',
		body: text,
		tag: `buenos-dias-${alarm.id}`,
		url: '/agenda/alarmas',
		ttl: 3 * 3600
	});
}
