/**
 * How many times something has happened under a key lately (an address's failed logins, its requests
 * for access), in memory: Seilide is one process. The time runs from the first, and then starts over.
 */
export function tally(windowMs: number, now: () => number = Date.now, maxKept = 10_000) {
	const kept = new Map<string, { since: number; n: number }>();
	const count = (key: string) => {
		const k = kept.get(key);
		if (!k) return 0;
		if (now() - k.since < windowMs) return k.n;
		kept.delete(key);
		return 0;
	};
	return {
		count,
		add(key: string) {
			const n = count(key);
			if (n) kept.get(key)!.n = n + 1;
			else {
				// Past the most kept, the oldest go.
				if (kept.size >= maxKept) kept.delete(kept.keys().next().value!);
				kept.set(key, { since: now(), n: 1 });
			}
		}
	};
}
