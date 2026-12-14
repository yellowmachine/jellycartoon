/**
 * The music house (#762): a second house of the family, the one whose snapserver the satellites
 * play from (a Raspberry with the music's disk), which Seilide does not reach from outside: no
 * tunnel. A satellite in the same home's network calls it for Seilide, as it orders its snapserver
 * for Altavoces (#751). Shared by the satellite (which copies this file: no other imports) and
 * Seilide.
 *
 * The satellite only calls the house's own API (`/api/v1/…`) at the address Seilide gives, with the
 * key Seilide keeps for it; it keeps neither.
 */

/** What the satellite says it can do, in its notices (`SATELLITE_CAN_HEADER`). */
export const HOUSE_CALL_CAN = 'casa-musica';

/** Only the house's API, and only these. */
export const HOUSE_CALL_PREFIX = '/api/v1/';
export type HouseCallMethod = 'GET' | 'POST';

/** One call to the music house, by a satellite, for Seilide. */
export interface HouseCall {
	id: string;
	/** The house's address, `https://…`, nothing behind. */
	url: string;
	key: string;
	method: HouseCallMethod;
	/** Under `HOUSE_CALL_PREFIX`. */
	path: string;
	/** JSON, sent as it is. */
	body?: unknown;
	/** As Seilide asks its house in someone's name: `x-persona`, `x-nombre`, `x-peque`. */
	headers?: Record<string, string>;
	/** Longer than this, given up. */
	timeoutMs: number;
}

/** What the house answered (`status`, its JSON `body`), or why it could not be asked. */
export interface HouseCallResult {
	id: string;
	status?: number;
	body?: unknown;
	/** Not reached at all: off, or not in this network. */
	problem?: string;
}

/** The headers a call may carry: the person it is in the name of, nothing else. */
export const HOUSE_CALL_HEADERS = ['x-persona', 'x-nombre', 'x-peque'] as const;

/** Whether the satellite may make it: the house's API, a known method, a plain address. */
export function houseCallAllowed(call: Pick<HouseCall, 'url' | 'method' | 'path'>) {
	if (call.method !== 'GET' && call.method !== 'POST') return false;
	if (!call.path.startsWith(HOUSE_CALL_PREFIX) || call.path.includes('..')) return false;
	try {
		const url = new URL(call.url);
		return (
			(url.protocol === 'https:' || url.protocol === 'http:') &&
			url.pathname === '/' &&
			!url.search &&
			!url.username
		);
	} catch {
		return false;
	}
}
