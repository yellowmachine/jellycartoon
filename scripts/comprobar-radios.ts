/**
 * Whether the radio stations (comun/radio.ts) still work: each one's Radio Browser entry is still
 * there and its stream gives audio (ffprobe). Run weekly by .github/workflows/radio.yml, which
 * sends the notice to Slack when one fails; by hand:
 *
 *   bun scripts/comprobar-radios.ts
 *
 * Exits 1 when a station fails, with the notice (Slack mrkdwn) in radio-aviso.txt: for an entry
 * gone, the entries now under its name, to swap the uuid by hand. Never counts a click
 * (`/json/url`): this is not someone listening.
 */

import { writeFileSync } from 'node:fs';
import { STATIONS, type RadioStation } from '../packages/comun/src/radio.ts';

const USER_AGENT = 'JellyCartoon/1.0 (https://github.com/yellowmachine/jellycartoon)';
const SERVERS = [
	'de1.api.radio-browser.info',
	'de2.api.radio-browser.info',
	'fi1.api.radio-browser.info'
];
const NOTICE_FILE = 'radio-aviso.txt';

interface Entry {
	stationuuid: string;
	name: string;
	url: string;
	url_resolved: string;
	favicon: string;
	votes: number;
	lastcheckok: number;
}

async function api<T>(path: string): Promise<T> {
	let lastError: unknown;
	for (const server of SERVERS) {
		try {
			const res = await fetch(`https://${server}${path}`, {
				headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
				signal: AbortSignal.timeout(15_000)
			});
			if (!res.ok) throw new Error(`${server} respondió ${res.status}`);
			return (await res.json()) as T;
		} catch (error) {
			lastError = error;
		}
	}
	throw lastError;
}

/** The link the app plays, as streamFor picks it (src/lib/server/radio.ts). */
function playedUrl(entry: Entry) {
	const playlistFile = /\.(pls|m3u|asx|xspf)(\?|$)/i.test(entry.url);
	return entry.url && !playlistFile ? entry.url : entry.url_resolved;
}

/** Whether ffprobe finds an audio stream there; twice, so one slow answer is not a failure. */
async function givesAudio(url: string): Promise<boolean> {
	for (let attempt = 0; attempt < 2; attempt++) {
		const probe = Bun.spawn(
			[
				'ffprobe',
				'-v',
				'error',
				'-rw_timeout',
				'15000000',
				'-user_agent',
				USER_AGENT,
				'-select_streams',
				'a',
				'-show_entries',
				'stream=codec_name',
				'-of',
				'csv=p=0',
				url
			],
			{ stdout: 'pipe', stderr: 'ignore' }
		);
		const timer = setTimeout(() => probe.kill(), 30_000);
		const out = await new Response(probe.stdout).text();
		clearTimeout(timer);
		if ((await probe.exited) === 0 && out.trim()) return true;
	}
	return false;
}

/** Entries now under the station's name, most voted first, that worked in their last check. */
async function candidates(station: RadioStation) {
	const params = new URLSearchParams({
		name: station.name,
		countrycode: station.country,
		order: 'votes',
		reverse: 'true',
		limit: '3',
		hidebroken: 'true'
	});
	const found = await api<Entry[]>(`/json/stations/search?${params}`).catch(() => []);
	return found.map((e) => {
		const notes = [`${e.votes} votos`, playedUrl(e).startsWith('https:') ? 'https' : 'http'];
		if (e.favicon) notes.push('con logo');
		return `    \`${e.stationuuid}\` «${e.name}» (${notes.join(', ')})`;
	});
}

async function main() {
	let entries: Entry[];
	try {
		entries = await api<Entry[]>(
			`/json/stations/byuuid?uuids=${STATIONS.map((s) => s.uuid).join(',')}`
		);
	} catch (error) {
		return [`No se pudo consultar Radio Browser: ${error}`];
	}
	const byUuid = new Map(entries.map((e) => [e.stationuuid, e]));
	const problems: string[] = [];
	for (const station of STATIONS) {
		const entry = byUuid.get(station.uuid);
		if (!entry) {
			const others = await candidates(station);
			problems.push(
				[
					`• *${station.name}*: su ficha ya no está en Radio Browser.`,
					...(others.length
						? ['  Fichas con ese nombre ahora:', ...others]
						: ['  Ninguna otra con ese nombre.'])
				].join('\n')
			);
			continue;
		}
		const ok = await givesAudio(playedUrl(entry));
		console.log(`${ok ? '✓' : '✗'} ${station.name}`);
		if (!ok) {
			const lastCheck =
				entry.lastcheckok === 1 ? 'a Radio Browser le funcionó' : 'a Radio Browser tampoco';
			problems.push(`• *${station.name}*: no suena (${lastCheck}). ${playedUrl(entry)}`);
		}
	}
	return problems;
}

const problems = await main();
if (problems.length) {
	const text = [
		`📻 Emisoras de radio que fallan (${problems.length} de ${STATIONS.length}):`,
		...problems
	].join('\n');
	console.log(`\n${text}`);
	writeFileSync(NOTICE_FILE, text);
	process.exit(1);
}
console.log(`\nLas ${STATIONS.length} emisoras funcionan.`);
