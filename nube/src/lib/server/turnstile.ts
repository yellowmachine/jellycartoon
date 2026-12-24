/**
 * Cloudflare Turnstile, against robots in the forms open to anyone (the landing page's «Pedir
 * acceso»): the widget (Turnstile.svelte) leaves a token in the form, and here Cloudflare is asked
 * whether it is good. Without its two keys, nothing is asked for.
 * https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
 */
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const FIELD = 'cf-turnstile-response';
const MAX_TOKEN = 2048;
const TIMEOUT_MS = 5000;

export function turnstile(
	keys: { siteKey?: string; secret?: string },
	ask: (url: string, init: RequestInit) => Promise<Response> = fetch
) {
	const { siteKey, secret } = keys;
	const on = !!siteKey && !!secret;
	return {
		on,
		/** Whether the form may go on. Cloudflare not answering is a no: it can be sent again. */
		async passes(form: FormData): Promise<boolean> {
			if (!on) return true;
			const token = form.get(FIELD);
			if (typeof token !== 'string' || !token || token.length > MAX_TOKEN) return false;
			try {
				const res = await ask(SITEVERIFY, {
					method: 'POST',
					body: new URLSearchParams({ secret, response: token }),
					signal: AbortSignal.timeout(TIMEOUT_MS)
				});
				const said = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
				if (said.success === true) return true;
				console.warn('[turnstile] Rechazado', said['error-codes']);
			} catch (error) {
				console.error('[turnstile] Cloudflare no responde', String(error));
			}
			return false;
		}
	};
}
