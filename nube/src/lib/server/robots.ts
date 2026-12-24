import { TURNSTILE_SECRET_KEY } from '$app/env/private';
import { PUBLIC_TURNSTILE_SITE_KEY } from '$app/env/public';
import { turnstile } from './turnstile.ts';

/** Turnstile with this Seilide's keys. */
export const robots = turnstile({
	siteKey: PUBLIC_TURNSTILE_SITE_KEY,
	secret: TURNSTILE_SECRET_KEY
});
