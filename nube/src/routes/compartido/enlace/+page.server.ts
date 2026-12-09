import { fail, redirect } from '@sveltejs/kit';
import { isMapShare } from 'comun/road/shared-place.ts';
import { placeChooser } from '#lib/server/shared-place.ts';
import type { Actions, PageServerLoad } from './$types';
import { kitchenOf } from '#lib/server/fridge.ts';
import { openRouterKey } from '#lib/server/family-settings.ts';
import { analyzeWish } from '#lib/server/wish-analysis.ts';
import { readDeliveryDay } from '#lib/server/delivery-analysis.ts';
import { readOrdersPage } from '#lib/server/orders-analysis.ts';
import { today } from '#lib/server/fridge.ts';
import { isKidAccount } from '#lib/server/kids.ts';
import { addWebNote } from '#lib/server/notes.ts';
import { subscribe, userPodcasts } from '#lib/server/podcasts/podcasts.ts';
import { linkKinds } from '#lib/server/shared-link.ts';
import { isLightCompany, linkOrder } from '#lib/shared-link.ts';
import { readTariffOfferText } from '#lib/server/expenses/receipt.ts';
import { offerFieldsFromAnswer } from '#lib/server/energy/offer-parse.ts';
import { OPEN_COOKIE } from '#lib/server/energy/simulation-view.ts';
import { addOffer } from '#lib/simulation-offers.ts';
import { carrierOf, countryCode, originOfTracking, trackingFrom } from '#lib/tracking.ts';
import {
	addDirectPurchase,
	addWish,
	setWishDelivery,
	setWishTracking,
	untrackedBought,
	UNTRACKED_SHOWN,
	linkOf,
	listWishes,
	productFromBrowser,
	readProduct
} from '#lib/server/wishes.ts';
import {
	knownShop,
	BOOKMARK_VERSION,
	MAX_PAGE_TEXT,
	MAX_WISH_NOTE,
	priceChangeParam,
	priceFromText,
	priceText,
	sameCurrency,
	shippingField,
	shippingFromText
} from '#lib/wishes.ts';

/**
 * A link shared with Seilide that is not a map's (those go to /compartido/sitio) nor its own (#586, #633): into someone's wishes, a
 * recipe, a podcast to follow, a note to read later, or sent by Mensajes. What it most likely is,
 * first (lib/shared-link.ts): a podcast, a recipe, a shop's product, else a note.
 */
export const load: PageServerLoad = async ({ url, locals }) => {
	const link = linkOf(url.searchParams.get('url'));
	if (!link) redirect(303, '/');
	const userId = locals.user!.id;
	const kid = await isKidAccount(userId);
	const k = await kitchenOf(userId);
	// A map's page, brought by «📥 A Seilide» from the computer: go there or keep it in Sitios.
	if (isMapShare(link)) redirect(303, await placeChooser(link, k));
	const { people } = await listWishes(k, userId, kid);
	const shop = knownShop(link);
	// From the computer's bookmark: what the browser read, shown and kept as it is.
	const read = productFromBrowser((name) => url.searchParams.get(name));
	const version = Number(url.searchParams.get('v') ?? 0);
	// What it is: a known shop's, a product; else from the bookmark's hints, or the page read here.
	const kinds = shop
		? { recipe: false, podcast: null }
		: await linkKinds(link, {
				recipe: version >= 5 ? url.searchParams.get('receta') === '1' : null,
				feed: version >= 5 ? url.searchParams.get('feed') : null
			});
	const followed = kinds.podcast
		? (await userPodcasts(k)).find((p) => p.feedUrl === kinds.podcast!.feedUrl)
		: undefined;
	const priced = Boolean(read?.priceCents);
	// A carrier's page: an order's tracking, for what they bought lately or another purchase.
	const carrier = carrierOf(link);
	// «Ver más compras»: 12 more each time, by the address (all the bookmark brought stays there).
	const shown = Math.max(
		Number(url.searchParams.get('compras')) || UNTRACKED_SHOWN,
		UNTRACKED_SHOWN
	);
	const bought = kid ? { items: [], more: false } : await untrackedBought(k, userId, shown);
	return {
		link,
		text: url.searchParams.get('texto') ?? read?.title ?? '',
		read: read
			? {
					title: read.title,
					imageUrl: read.imageUrl,
					price: priceText(read.priceCents, read.currency),
					precio: url.searchParams.get('precio') ?? '',
					envio: shippingField(read.shippingCents),
					foto: read.imageUrl ?? '',
					nota: (url.searchParams.get('nota') ?? '').slice(0, MAX_WISH_NOTE)
				}
			: null,
		shop,
		people: people.filter((p) => p.writes),
		/** Read by an earlier bookmark than today's. */
		oldBookmark: Boolean(read) && version < BOOKMARK_VERSION,
		podcast: kinds.podcast && { ...kinds.podcast, followed: followed?.id ?? null },
		order: linkOrder({
			wish: Boolean(shop) || priced,
			recipe: kinds.recipe,
			podcast: Boolean(kinds.podcast),
			canWish: people.some((p) => p.writes),
			canNote: !kid,
			tracking: Boolean(carrier),
			canTrack: !kid
		}),
		/**
		 * «¿De qué compra es?»: the carrier, what they bought lately with no tracking yet, and its page
		 * as it came, its # included (DHL's number is there), which `link` leaves out.
		 */
		tracking: kid
			? null
			: {
					carrier,
					untracked: bought.items,
					more: bought.more,
					url: trackingFrom(url.searchParams.get('url')) ?? link
				},
		/** «Analizar con IA», and a light offer to Simulación: the grown-ups', with the family's key. */
		// From the bookmark (`v`), also on a carrier's page, where it reads no product.
		canAnalyze: (Boolean(read) || version > 0) && !kid && Boolean(await openRouterKey(k)),
		/** A light company's (a phone's share brings no text): to read it in Simulación by a screenshot. */
		lightCompany: !kid && isLightCompany(new URL(link).hostname.replace(/^www\./, '')),
		/** Mensajes is the grown-ups' (#551). */
		messages: !kid
	};
};

export const actions: Actions = {
	/** «Analizar con IA»: the page's text, from the bookmark; what it says, for the card. */
	analyze: async ({ request, locals }) => {
		const userId = locals.user!.id;
		if (await isKidAccount(userId)) return fail(403, { message: 'Esto es de los mayores' });
		const text = (await request.formData()).get('pagina');
		if (typeof text !== 'string' || text.length > 2 * MAX_PAGE_TEXT)
			return fail(400, { message: 'No ha llegado el texto de la página' });
		const read = await analyzeWish(await kitchenOf(userId), text);
		if ('problem' in read) return fail(503, { message: read.problem });
		return { analysis: read };
	},
	/**
	 * «Calcularla en Energía»: a light offer's page, its text from the bookmark, read by the AI into
	 * the simulation this device had open, in its first offer free (#669), calculated with the
	 * family's bills. Nothing kept.
	 */
	offer: async ({ request, locals, cookies }) => {
		const userId = locals.user!.id;
		if (await isKidAccount(userId)) return fail(403, { message: 'Esto es de los mayores' });
		const text = (await request.formData()).get('pagina');
		if (typeof text !== 'string' || !text.trim() || text.length > 2 * MAX_PAGE_TEXT)
			return fail(400, { message: 'No ha llegado el texto de la página' });
		let fields: Record<string, string>;
		try {
			fields = offerFieldsFromAnswer(await readTariffOfferText(await kitchenOf(userId), text), '');
		} catch (err) {
			return fail(502, {
				message: err instanceof Error ? err.message : 'La IA no ha podido leer la oferta'
			});
		}
		// To the simulation this device had open (#669): in the first offer free, or waiting.
		const added = addOffer(cookies.get(OPEN_COOKIE) ?? '', fields);
		redirect(303, `/enchufes/simulacion?${added.query}#resultados`);
	},
	/** «Leer la fecha con IA»: the day a carrier's page says the order comes, from the bookmark's text. */
	delivery: async ({ request, locals }) => {
		const userId = locals.user!.id;
		if (await isKidAccount(userId)) return fail(403, { message: 'Esto es de los mayores' });
		const text = (await request.formData()).get('pagina');
		if (typeof text !== 'string' || !text.trim() || text.length > 2 * MAX_PAGE_TEXT)
			return fail(400, { message: 'No ha llegado el texto de la página' });
		const read = await readDeliveryDay(await kitchenOf(userId), text, today());
		if ('problem' in read) return fail(503, { message: read.problem });
		return { delivery: read.day, country: read.country };
	},
	/**
	 * «Leer los pedidos con IA» (#756): a shop's orders page with no reader of its own, its text from
	 * the bookmark read by the family's AI, to Deseos to be confirmed, after the `#` as the
	 * bookmark sends Amazon's and IberLibro's.
	 */
	orders: async ({ request, locals }) => {
		const userId = locals.user!.id;
		if (await isKidAccount(userId)) return fail(403, { message: 'Esto es de los mayores' });
		const form = await request.formData();
		const text = form.get('pagina');
		const link = linkOf(form.get('url'));
		if (typeof text !== 'string' || !text.trim() || text.length > 2 * MAX_PAGE_TEXT || !link)
			return fail(400, { message: 'No ha llegado el texto de la página' });
		const host = new URL(link).hostname.toLowerCase();
		const read = await readOrdersPage(await kitchenOf(userId), text, host, today());
		if ('problem' in read) return fail(503, { message: read.problem });
		if (!read.sent.o.length)
			return fail(422, { message: 'La IA no ha encontrado pedidos en esta página' });
		redirect(303, `/deseos/pedidos#pedidos=${encodeURIComponent(JSON.stringify(read.sent))}`);
	},
	/** «Suscribirme» (#633): followed in Radio → Podcasts; already, the same. */
	podcast: async ({ request, locals }) => {
		const feed = (await request.formData()).get('feed');
		if (typeof feed !== 'string' || !feed) return fail(400, { message: 'Falta el podcast' });
		let id: number;
		try {
			id = await subscribe(await kitchenOf(locals.user!.id), feed);
		} catch (err) {
			return fail(502, {
				message: err instanceof Error ? err.message : 'No se pudo leer el podcast'
			});
		}
		redirect(303, `/radio/podcasts/${id}`);
	},
	/** «Guardar en Notas» (#633): its name and the link, private, to read later. Not for children. */
	note: async ({ request, locals }) => {
		const userId = locals.user!.id;
		if (await isKidAccount(userId)) return fail(403, { message: 'Notas es de los mayores' });
		const form = await request.formData();
		const link = linkOf(form.get('url'));
		if (!link) return fail(400, { message: 'Falta el enlace' });
		const title = String(form.get('titulo') ?? '')
			.replace(/\s+/g, ' ')
			.trim()
			.slice(0, 300);
		const { id, read } = await addWebNote(await kitchenOf(userId), userId, { link, title });
		redirect(303, `/notas?texto&ver=${id}${read ? '' : '&sin'}`);
	},
	/**
	 * «Es el seguimiento de un pedido»: the link, as the tracking of one of theirs bought lately, or of
	 * «Otra compra» (named, never wished) into their list as bought today. Not for children.
	 */
	tracking: async ({ request, locals }) => {
		const userId = locals.user!.id;
		if (await isKidAccount(userId)) return fail(403, { message: 'Esto es de los mayores' });
		const form = await request.formData();
		const url = trackingFrom(String(form.get('url') ?? ''));
		if (!url) return fail(400, { message: 'Falta el enlace' });
		const k = await kitchenOf(userId);
		// Several, one parcel: the same tracking, day and country on each.
		const which = form.getAll('compra').map(String);
		const ids = [...new Set(which.map(Number))].filter((n) => Number.isInteger(n) && n > 0);
		if (!ids.length && !which.includes('otra'))
			return fail(400, { message: 'Elige de qué compra es' });
		const day = String(form.get('llega') ?? '');
		const expected = /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
		// Where it comes from: read by the AI from the page, else by a postal number.
		const origin = countryCode(form.get('origen')) ?? originOfTracking(url);
		const title = String(form.get('titulo') ?? '').trim();
		if (which.includes('otra') && !title)
			return fail(400, { message: 'Dile un nombre a la compra: «Cargador del portátil»' });
		for (const id of ids) {
			const done = expected
				? await setWishDelivery(k, userId, id, { url, expected, origin })
				: await setWishTracking(k, userId, id, url, origin);
			if (!done) return fail(404, { message: 'Alguna de esas compras ya no está' });
		}
		if (which.includes('otra')) {
			const id = await addDirectPurchase(k, userId, {
				title,
				shop: String(form.get('tienda') ?? ''),
				tracking: url,
				expected,
				origin
			});
			if (!id) return fail(403, { message: 'No tienes lista de deseos en la familia' });
		}
		redirect(303, '/deseos#en-camino');
	},
	wish: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const form = await request.formData();
		const link = linkOf(form.get('url'));
		const personId = Number(form.get('persona'));
		if (!link || !Number.isInteger(personId) || personId <= 0)
			return fail(400, { message: 'Falta el enlace o para quién es' });
		const texto = form.get('texto');
		const field = (name: string) => {
			const v = form.get(name);
			return typeof v === 'string' ? v : null;
		};
		const precio = field('precio');
		if (precio?.trim() && !priceFromText(precio))
			return fail(400, { message: 'Ese precio no se entiende: 12,30' });
		const envio = shippingFromText(field('envio'));
		if (field('envio')?.trim() && !envio)
			return fail(400, { message: 'Ese envío no se entiende: 4,99 o gratis' });
		if (envio?.currency && !sameCurrency(envio.currency, priceFromText(precio)?.currency ?? null))
			return fail(400, { message: 'El envío, en la misma moneda que el precio' });
		const product =
			productFromBrowser(field) ??
			(await readProduct(link, typeof texto === 'string' ? texto : null));
		const done = await addWish(
			await kitchenOf(userId),
			userId,
			await isKidAccount(userId),
			personId,
			product,
			field('nota')
		);
		if ('refused' in done) return fail(403, { message: 'En esa lista no puedes añadir' });
		// Already there: that one, shown, rather than a second.
		redirect(
			303,
			'already' in done
				? `/deseos?persona=${personId}&ya=${done.already}${done.change ? `&precio=${priceChangeParam(done.change)}` : ''}`
				: `/deseos?persona=${personId}`
		);
	}
};
