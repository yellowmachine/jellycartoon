import { tally } from '../tally.ts';

/**
 * The failed logins of `/rest` (#625), an open door to the Internet, counted in memory: with too
 * many of them in a while, no more are looked at. By address and by address and account together,
 * never by account alone: whoever knows an email could then leave its owner without music. The
 * passwords, made by Seilide (20 characters), are not for guessing; this is so that trying costs
 * nothing here (the database, the KMS).
 */
export const WINDOW_MS = 15 * 60_000;
/** A phone with the old password asks a lot at once, and only locks itself. */
export const MAX_PER_ACCOUNT = 20;
export const MAX_PER_ADDRESS = 100;

export function attempts(now: () => number = Date.now) {
	const failures = tally(WINDOW_MS, now);
	const keysOf = (ip: string, account: string) => [
		{ key: `ip ${ip}`, max: MAX_PER_ADDRESS },
		// An account as long as one likes is not kept.
		{ key: `cuenta ${ip} ${account.slice(0, 100)}`, max: MAX_PER_ACCOUNT }
	];
	return {
		blocked: (ip: string, account: string) =>
			keysOf(ip, account).some(({ key, max }) => failures.count(key) >= max),
		failed(ip: string, account: string) {
			for (const { key } of keysOf(ip, account)) failures.add(key);
		}
	};
}
