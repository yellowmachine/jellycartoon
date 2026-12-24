import { reconcileFiles } from '#lib/server/storage.ts';
import { resumeMoves } from '#lib/server/storage-move.ts';
import { redirect } from '@sveltejs/kit';
import { sequence, type Handle, type ServerInit } from '@sveltejs/kit/hooks';
import { building, dev } from '$app/env';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { auth } from '#lib/server/auth.ts';
import { startScheduler } from '#lib/server/scheduler.ts';
import { noteCosts } from '#lib/server/ai-spend.ts';
import { keepBlocks } from '#lib/server/ai-stopped.ts';
import { migrateToKms } from '#lib/server/kms-migrate.ts';
import { isKidAccount, kidMayOpen } from '#lib/server/kids.ts';
import { robots } from '#lib/server/robots.ts';
import { rejectMalformedPath } from 'comun/server/malformed-path.ts';
// The smart plugs' hub (#396), left on globalThis for server.js and the Vite plugin.
import '#lib/server/plugs/plugs.ts';
// Their notices (#396, phase 3): a washing machine done, a fridge stopped…
import '#lib/server/plugs/notices.ts';

/**
 * Signing in, Better Auth's own and the health check; and the house's API, with its key, checked
 * by each route (house-keys.ts). The rest needs a session.
 */
/**
 * The cloud's own clock: the families' alarms and agenda notices (scheduler.ts); the AI's costs,
 * and each family's AI stopped (ai-stopped.ts).
 */
export const init: ServerInit = () => {
	if (building) return;
	if (!dev && !robots.on)
		console.warn(
			'[turnstile] Faltan PUBLIC_TURNSTILE_SITE_KEY o TURNSTILE_SECRET_KEY: «Pedir acceso» no comprueba si es un robot'
		);
	startScheduler();
	noteCosts();
	keepBlocks();
	// With the KMS just on (#326), what was kept before it, kept again with it.
	void migrateToKms();
	// Each family's files counted (#480): those from before, and what went wrong between the two.
	void reconcileFiles().catch((err) =>
		console.error('[ficheros] No se pudo poner al día el espacio', err)
	);
	// Files on their way to a family's own storage (#480): on from where a restart stopped them.
	void resumeMoves().catch((err) => console.error('[ficheros] No se pudo seguir el paso', err));
};

/**
 * `/s/`: a shared trip's link (#81), for whoever has it; `/p/`, a shared walk's (#434);
 * `/invitacion/`, an invitation's.
 */
const PUBLIC_PATHS = [
	'/login',
	// What is kept and where it goes: read before having an account.
	'/privacidad',
	// «Eliminar mi cuenta» (#315): by then there is no session.
	'/cuenta/eliminada',
	'/api/auth',
	'/api/health',
	'/api/casa/',
	// The voice satellites Seilide serves (#296), with their key (satellites.ts), at the house's paths.
	'/api/voice/',
	'/api/satelite/',
	'/api/salon/bajar',
	'/api/calendario/',
	// The apps' AI, with the person's access token (app-ai.ts).
	'/api/ia/',
	// How each night's copy of the VPS's apps went (deploy/vps-backup.sh), with its token (admin.ts).
	'/api/admin/copias',
	// Oración's recordings for the house's mpv (#339), with the family's pass (prayer-pass.ts).
	'/api/oracion/pase/',
	'/s/',
	'/p/',
	'/invitacion/',
	// «¿Quién eres?» (#303): a child choosing its drawing on the family's device, by its cookie.
	'/quien',
	'/api/quien/',
	// bunq's calls on each movement (#502), with the token in their address (banks/bank.ts).
	'/api/bancos/',
	// OwnTracks on a person's phone (#593), with their password as Basic auth (owntracks-scope.ts).
	'/api/owntracks',
	// Music apps (#625, Subsonic), with the person's email and password for apps (subsonic/auth.ts).
	'/rest/'
];

/**
 * Where the OpenID provider's clients, houses and apps, post from their servers, without an Origin:
 * they prove who they are with their secret, not a session's cookie.
 */
const CLIENT_POSTS = [
	'/api/auth/oauth2/token',
	'/api/auth/oauth2/introspect',
	'/api/auth/oauth2/revoke'
];
const FORM_TYPES = [
	'application/x-www-form-urlencoded',
	'multipart/form-data',
	'text/plain',
	'application/x-sveltekit-formdata'
];

/** SvelteKit's own check against forms from other sites (off in vite.config.ts), but for those. */
const checkCsrf: Handle = ({ event, resolve }) => {
	const { request, url } = event;
	const type = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
	const forbidden =
		!dev &&
		!CLIENT_POSTS.includes(url.pathname) &&
		// bunq's calls (#502): from its servers, without an Origin; only a token, nothing read.
		!url.pathname.startsWith('/api/bancos/') &&
		// OwnTracks (#593): from the phone's app, without an Origin; its password says whose.
		url.pathname !== '/api/owntracks' &&
		['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) &&
		(!type || FORM_TYPES.includes(type)) &&
		request.headers.get('origin') !== url.origin;
	if (forbidden)
		return new Response(`Cross-site ${request.method} form submissions are forbidden`, {
			status: 403
		});
	return resolve(event);
};

const session: Handle = async ({ event, resolve }) => {
	const session = await auth.api.getSession({ headers: event.request.headers });
	if (session) {
		event.locals.session = session.session;
		event.locals.user = session.user;
		// A child, only where it may (#303): a page elsewhere takes it home; an API says no.
		const { pathname } = event.url;
		if (!kidMayOpen(pathname, event.request.method) && (await isKidAccount(session.user.id))) {
			if (pathname.startsWith('/api/')) return new Response('Forbidden', { status: 403 });
			redirect(303, '/');
		}
	} else if (
		// `/` alone: the landing page, for whoever has no session.
		event.url.pathname !== '/' &&
		!PUBLIC_PATHS.some((p) => event.url.pathname.startsWith(p))
	) {
		if (event.url.pathname.startsWith('/api/'))
			return new Response('Unauthorized', { status: 401 });
		redirect(303, `/login?next=${encodeURIComponent(event.url.pathname + event.url.search)}`);
	}
	return svelteKitHandler({ event, resolve, auth, building });
};

export const handle = sequence(rejectMalformedPath, checkCsrf, session);
