import { and, eq, gt } from 'drizzle-orm';
import { APIError } from 'better-auth/api';
import { auth } from '#lib/server/auth.ts';
import { authDb } from '#lib/server/db/index.ts';
import { session } from '#lib/server/db/schema.ts';
import { forgetTrustedDevices } from '#lib/server/trusted-devices.ts';
import { deviceOf } from '#lib/session-device.ts';

/**
 * The sessions of whoever asks (#657), for Ajustes → Cuenta: where they are open, to close one (a
 * phone lost or stolen) or all the others, without changing the password. Read from Better Auth's
 * own table, only that person's: its `listSessions` asks for a session opened less than a day ago
 * («fresh»), and these last 30. Closed by Better Auth, which asks for none. Their tokens never leave
 * the server: each is known by its id.
 *
 * Closing asks for the code of the second step (or, without it, the password): a thief with the
 * phone's session still open cannot close the owner's, who can close the thief's.
 */

export interface OpenSession {
	id: string;
	/** «Chrome en Android». */
	device: string;
	ip: string | null;
	createdAt: Date;
	/** When it was last renewed: about when it was last used. */
	updatedAt: Date;
	current: boolean;
}

const alive = (userId: string) =>
	authDb
		.select()
		.from(session)
		.where(and(eq(session.userId, userId), gt(session.expiresAt, new Date())));

export async function openSessions(userId: string, currentId: string): Promise<OpenSession[]> {
	return (await alive(userId))
		.map((s) => ({
			id: s.id,
			device: deviceOf(s.userAgent),
			ip: s.ipAddress ?? null,
			createdAt: s.createdAt,
			updatedAt: s.updatedAt,
			current: s.id === currentId
		}))
		.sort((a, b) => Number(b.current) - Number(a.current) || +b.updatedAt - +a.updatedAt);
}

/** Wrong ones allowed, by person, before none is tried for a while: a 6-digit code is guessable. */
const MAX_WRONG = 5;
const LOCKED_MS = 15 * 60_000;
const wrong = new Map<string, number[]>();

export type Confirmed = 'ok' | 'wrong' | 'locked';

/**
 * Whether it is really the owner: a code of the second step if it is on (`confirmSecondStep`),
 * else the password. Checked by Better Auth (verifyTOTP with a session only checks it; verifyPassword).
 */
export async function confirmOwner(
	headers: Headers,
	user: { id: string; twoFactorEnabled?: boolean | null },
	given: string,
	now = Date.now()
): Promise<Confirmed> {
	// With the second step, its code (or a recovery one: the app may be on the stolen phone).
	if (user.twoFactorEnabled) return confirmSecondStep(headers, user.id, given, now);
	const recent = (wrong.get(user.id) ?? []).filter((t) => t > now - LOCKED_MS);
	wrong.set(user.id, recent);
	if (recent.length >= MAX_WRONG) return 'locked';
	const text = given.trim();
	try {
		if (!text) throw new APIError('BAD_REQUEST');
		await auth.api.verifyPassword({ body: { password: text }, headers });
		wrong.delete(user.id);
		return 'ok';
	} catch (error) {
		if (!(error instanceof APIError)) throw error;
		recent.push(now);
		return 'wrong';
	}
}

/**
 * The second step, for what would let a thief with the session and the password keep the account
 * (#657): taking the second step away, or new recovery codes. The code from the app, or one of the
 * recovery codes (with its «-»: then used up), for whoever lost the app. The same limit as above.
 */
export async function confirmSecondStep(
	headers: Headers,
	userId: string,
	given: string,
	now = Date.now()
): Promise<Confirmed> {
	const recent = (wrong.get(userId) ?? []).filter((t) => t > now - LOCKED_MS);
	wrong.set(userId, recent);
	if (recent.length >= MAX_WRONG) return 'locked';
	const code = given.replace(/\s+/g, '');
	try {
		if (!code) throw new APIError('BAD_REQUEST');
		if (/^\d{6}$/.test(code)) await auth.api.verifyTOTP({ body: { code }, headers });
		else await auth.api.verifyBackupCode({ body: { code }, headers });
		wrong.delete(userId);
		return 'ok';
	} catch (error) {
		if (!(error instanceof APIError)) throw error;
		recent.push(now);
		return 'wrong';
	}
}

/** One of one's own, by its id; not this one (that is «Salir»). False if it is not there. */
export async function closeSession(
	headers: Headers,
	id: string,
	currentId: string,
	userId: string
) {
	if (id === currentId) return false;
	const found = (await alive(userId)).find((s) => s.id === id);
	if (!found) return false;
	await auth.api.revokeSession({ body: { token: found.token }, headers });
	await forgetTrustedDevices(userId);
	return true;
}

/** All but this one. */
export async function closeOtherSessions(headers: Headers, userId: string) {
	await auth.api.revokeOtherSessions({ headers });
	await forgetTrustedDevices(userId);
}
