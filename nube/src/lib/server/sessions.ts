import { auth } from '#lib/server/auth.ts';
import { forgetTrustedDevices } from '#lib/server/trusted-devices.ts';
import { deviceOf } from '#lib/session-device.ts';

/**
 * The sessions of whoever asks (#657), for Ajustes → Cuenta: where they are open, to close one (a
 * phone lost or stolen) or all the others, without changing the password. By Better Auth, with the
 * request's own cookie: only one's own. Their tokens never leave the server: each is known by its id.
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

export async function openSessions(headers: Headers, currentId: string): Promise<OpenSession[]> {
	const list = await auth.api.listSessions({ headers });
	return list
		.map((s) => ({
			id: s.id,
			device: deviceOf(s.userAgent),
			ip: s.ipAddress ?? null,
			createdAt: new Date(s.createdAt),
			updatedAt: new Date(s.updatedAt),
			current: s.id === currentId
		}))
		.sort((a, b) => Number(b.current) - Number(a.current) || +b.updatedAt - +a.updatedAt);
}

/** One of one's own, by its id; not this one (that is «Salir»). False if it is not there. */
export async function closeSession(
	headers: Headers,
	id: string,
	currentId: string,
	userId: string
) {
	if (id === currentId) return false;
	const list = await auth.api.listSessions({ headers });
	const found = list.find((s) => s.id === id);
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
