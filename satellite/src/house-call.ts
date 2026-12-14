import {
	HOUSE_CALL_HEADERS,
	houseCallAllowed,
	type HouseCall,
	type HouseCallResult
} from '../../packages/comun/src/house-call.ts';

/**
 * The music house through the satellite (#762): Seilide's calls to the family's second house (the
 * one whose snapserver it plays from), which only something inside the home's network reaches.
 * Each call once, answered back to Seilide; only to the house's own API (house-call.ts).
 */

/** Bigger answers than this are not passed on: a catalogue of songs is far less. */
const MAX_BYTES = 8 * 1024 * 1024;

export interface HouseCallDeps {
	answer: (result: HouseCallResult) => Promise<void>;
	log: (line: string) => void;
	fetch?: typeof fetch;
}

export function createHouseCalls(deps: HouseCallDeps) {
	const doFetch = deps.fetch ?? fetch;
	/** Those already taken: the notices bring them again until Seilide has the answer. */
	const taken = new Set<string>();

	async function call(c: HouseCall): Promise<HouseCallResult> {
		if (!houseCallAllowed(c)) return { id: c.id, problem: 'Esa llamada no se hace' };
		const headers: Record<string, string> = {
			'x-api-key': c.key,
			'content-type': 'application/json'
		};
		for (const name of HOUSE_CALL_HEADERS) {
			const value = c.headers?.[name];
			if (typeof value === 'string') headers[name] = value;
		}
		let res: Response;
		try {
			res = await doFetch(`${c.url.replace(/\/+$/, '')}${c.path}`, {
				method: c.method,
				headers,
				body: c.method === 'POST' ? JSON.stringify(c.body ?? {}) : undefined,
				signal: AbortSignal.timeout(Math.min(Math.max(c.timeoutMs, 1000), 60_000))
			});
		} catch (err) {
			return {
				id: c.id,
				problem: `La casa de música no contesta (${err instanceof Error ? err.message : String(err)})`
			};
		}
		const text = await res.text().catch(() => '');
		if (text.length > MAX_BYTES)
			return { id: c.id, problem: 'La casa de música contestó demasiado' };
		let body: unknown;
		try {
			body = text ? JSON.parse(text) : null;
		} catch {
			body = null;
		}
		return { id: c.id, status: res.status, body };
	}

	return {
		/** Seilide's calls, each once, answered. */
		async doCalls(calls: HouseCall[]) {
			for (const c of calls) {
				if (taken.has(c.id)) continue;
				taken.add(c.id);
				const result = await call(c);
				if (result.problem) deps.log(`Casa de música: ${result.problem}`);
				else if ((result.status ?? 200) >= 400)
					deps.log(`Casa de música: ${c.path} contestó ${result.status}`);
				await deps
					.answer(result)
					.catch((err) =>
						deps.log(
							`Casa de música: no se pudo dar la respuesta (${err instanceof Error ? err.message : String(err)})`
						)
					);
			}
			// Forgotten once Seilide no longer sends them.
			const now = new Set(calls.map((c) => c.id));
			for (const id of taken) if (!now.has(id)) taken.delete(id);
		},
		call
	};
}
