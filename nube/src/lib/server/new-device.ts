import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { BETTER_AUTH_SECRET } from '$app/env/private';
import { sendNewSignIn } from '#lib/server/emails.ts';
import { KID_EMAIL_DOMAIN } from '#lib/server/password-reset.ts';
import { deviceOf } from '#lib/session-device.ts';

/**
 * Someone came in from a device the account had not been on (#657): told by email, so that a
 * stolen password does not go unnoticed. Once really in, after the second step if there is one (the
 * login page's actions: a password alone with the code still to come is not in). A device is known
 * by a cookie of its own, kept a year, with the account's id signed: without it (another browser,
 * its cookies cleared), it is new again. Not the children's accounts, which have no email.
 */

const COOKIE = 'seilide-aparato-conocido';
const MAX_AGE = 365 * 24 * 60 * 60;

const mark = (userId: string) =>
	createHmac('sha256', BETTER_AUTH_SECRET).update(`aparato-conocido|${userId}`).digest('base64url');

function known(cookies: Cookies, userId: string) {
	const got = Buffer.from(cookies.get(COOKIE) ?? '');
	const want = Buffer.from(mark(userId));
	return got.length === want.length && timingSafeEqual(got, want);
}

const at = new Intl.DateTimeFormat('es-ES', {
	dateStyle: 'long',
	timeStyle: 'short',
	timeZone: 'Europe/Madrid'
});

export function noteSignIn(
	cookies: Cookies,
	user: { id: string; email: string },
	from: { userAgent: string | null; ip: string | null },
	now = new Date()
) {
	if (user.email.endsWith(`@${KID_EMAIL_DOMAIN}`) || known(cookies, user.id)) return false;
	cookies.set(COOKIE, mark(user.id), {
		path: '/',
		maxAge: MAX_AGE,
		httpOnly: true,
		sameSite: 'lax'
	});
	void sendNewSignIn(user.email, {
		device: deviceOf(from.userAgent),
		ip: from.ip,
		at: at.format(now)
	}).catch((e) => console.error('[cuentas] No se pudo avisar de la entrada nueva', e));
	return true;
}
