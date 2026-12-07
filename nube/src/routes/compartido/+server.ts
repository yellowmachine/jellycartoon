import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isMapShare } from 'comun/road/shared-place.ts';
import { kitchenOf } from '#lib/server/fridge.ts';
import { placeChooser } from '#lib/server/shared-place.ts';
import { ownPath } from '#lib/own-link.ts';

/**
 * Where «Compartir → Nube» lands (the manifest's share_target): a place from a map goes to the
 * question of going there now (Carretera, jellycartoon's #78) or keeping it in Viajes → Sitios
 * (/compartido/sitio); another link, to the question of what to
 * do with it (/compartido/enlace: a wish, #586, or a recipe); a link of Seilide itself (an invitation to link families, #464), to
 * its page; a file, through the service worker, to Gastos. From Android the
 * shared address comes inside `text`, not in `url`.
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	const text = ['title', 'text', 'url']
		.map((key) => url.searchParams.get(key)?.trim())
		.filter(Boolean)
		.join(' ')
		.slice(0, 2000);
	const shared = ['url', 'text', 'title']
		.map((key) => url.searchParams.get(key)?.match(/https?:\/\/\S+/)?.[0] ?? null)
		.find(Boolean);
	const own = shared ? ownPath(shared, url.origin) : null;
	// Not `/compartido` itself, which would come back here.
	if (own && !own.startsWith('/compartido')) redirect(303, own);
	if (isMapShare(text)) redirect(303, await placeChooser(text, await kitchenOf(locals.user!.id)));
	if (!shared) redirect(303, '/');
	// Another link: what to do with it, a product's or a recipe's (#586).
	redirect(303, `/compartido/enlace?${new URLSearchParams({ url: shared, texto: text })}`);
};

/**
 * The share_target is a POST, for files; the service worker takes it. Without one yet (the app
 * opened for the first time), here: a link or a text, to the GET; a file cannot reach the page from
 * here, so Gastos says to share it again.
 */
export const POST: RequestHandler = async ({ request }) => {
	const form = await request.formData().catch(() => null);
	const file = form?.get('archivo');
	if (file instanceof File && file.size) redirect(303, '/gastos?compartido=archivo');
	const params = new URLSearchParams();
	for (const key of ['title', 'text', 'url']) {
		const value = form?.get(key);
		if (typeof value === 'string' && value) params.set(key, value);
	}
	redirect(303, `/compartido?${params}`);
};
