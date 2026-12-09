<script lang="ts">
	import {
		cleanPageText,
		MAX_WISH_NOTE,
		MAX_WISH_TITLE,
		priceChangeText,
		readPageText,
		readPriceChange,
		seenOn,
		type PriceChange
	} from '#lib/wishes.ts';
	import { onDestroy } from 'svelte';
	import { untrack } from 'svelte';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { afterNavigate, goto, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import { looksLikeLightOffer } from '#lib/shared-link.ts';
	import { looksLikeOrders } from '#lib/shop-orders.ts';
	import { countryName, flagOf } from '#lib/tracking.ts';
	import { field, primary, secondary, select } from '#lib/styles.ts';
	import Espera from '#lib/components/Espera.svelte';
	import type { WishAnalysis } from '#lib/server/wish-analysis.ts';
	import type { PageProps } from './$types';

	/**
	 * What to do with a shared link (#586, #633): a wish of someone's, a recipe, a podcast to follow,
	 * a note to read later, or sent to someone. The likeliest first and marked (lib/shared-link.ts).
	 */
	let { data, form }: PageProps = $props();

	const first = $derived(data.order[0]);
	const marked = (place: string) =>
		first === place ? 'border-amber-500/60 bg-amber-500/5' : 'border-zinc-800';
	const button = (place: string) => (first === place ? primary : secondary);
	let following = $state(false);
	const host = $derived(new URL(data.link).hostname.replace(/^www\./, ''));
	/** What came with it (Android puts the address in the text too): without addresses. */
	const said = $derived(
		data.text
			.replace(/https?:\/\/\S+/g, ' ')
			.replace(/\s+/g, ' ')
			.trim()
	);
	let forWhom = $state('');
	$effect(() => {
		if (!forWhom) forWhom = data.people.find((p) => p.me)?.id ?? data.people[0]?.id ?? '';
	});
	let saving = $state(false);

	// ——— From the bookmark: what it read, to correct; and «Analizar con IA» ———

	let title = $state(untrack(() => data.read?.title ?? ''));
	let price = $state(untrack(() => (data.read?.price && data.read.precio) || ''));
	let shipping = $state(untrack(() => data.read?.envio ?? ''));
	let note = $state(untrack(() => data.read?.nota ?? ''));
	/** The page's text, after the #: here only, until «Analizar con IA» sends it. */
	let pageText = $state<string | null>(null);
	let analyzing = $state(false);
	/** What the AI said, or why not. */
	let analyzed = $state<string | null>(null);
	afterNavigate(() => {
		const text = readPageText(location.hash);
		if (!text) return;
		pageText = cleanPageText(text);
		// Out of the address, so it does not stay in it.
		replaceState(location.pathname + location.search, {});
	});
	const analyze: SubmitFunction = () => {
		analyzing = true;
		analyzed = null;
		return async ({ result }) => {
			analyzing = false;
			if (result.type !== 'success') {
				analyzed =
					result.type === 'failure'
						? String(result.data?.message ?? 'La IA no ha podido leerla')
						: 'La IA no ha podido leerla';
				return;
			}
			const a = result.data?.analysis as WishAnalysis;
			if (a.title) title = a.title;
			if (a.price) price = a.price;
			if (a.shipping) shipping = a.shipping;
			if (a.options) note = a.options;
			analyzed = a.price
				? 'Leído por la IA: compruébalo antes de guardar.'
				: 'Leído por la IA, sin encontrar un precio claro: compruébalo antes de guardar.';
		};
	};
	/** Kept from the computer's bookmark: its list, said for a moment before the tab closes. */
	let kept = $state<{ list: string; already: boolean; change: PriceChange | null } | null>(null);
	/** Seconds until it closes, counted down on its button. */
	let left = $state(6);
	let closing: ReturnType<typeof setTimeout> | undefined;
	onDestroy(stay);

	function stay() {
		clearTimeout(closing);
	}

	/**
	 * The bookmark opened this tab over the shop's: closed, the shop is back and tabs do not pile up.
	 * A browser that does not let it close (a shop that cuts the link, a tab with history) stays
	 * here, so on to the list as always.
	 */
	function keptFromBookmark(list: string) {
		const params = new URL(list, location.href).searchParams;
		kept = {
			list,
			already: params.has('ya'),
			change: readPriceChange(params.get('precio'))
		};
		countDown();
	}

	function countDown() {
		closing = setTimeout(() => {
			left -= 1;
			if (left > 0) countDown();
			else backToShop(kept!.list);
		}, 1000);
	}

	function backToShop(list: string) {
		stay();
		window.close();
		closing = setTimeout(() => void goto(list), 400);
	}
	const card = 'rounded-lg border p-4 flex flex-col gap-3';

	/** A light offer, from its site or its text: first, to calculate it with the bills. */
	const lightOffer = $derived(
		(data.canAnalyze && pageText !== null && looksLikeLightOffer(host, pageText)) ||
			data.lightCompany
	);
	let readingOffer = $state(false);
	/** A shop's orders page (#756), with no reader of its own: to be read by the AI. */
	const shopOrders = $derived(
		data.canAnalyze && pageText !== null && !lightOffer && looksLikeOrders(pageText)
	);
	let readingOrders = $state(false);

	/** When it comes: by hand, or read by the AI from the page's text. */
	let expected = $state('');
	/** Where it comes from, read by the AI with the day (an ISO code); else by the number, on saving. */
	let origin = $state<string | null>(null);
	let readingDay = $state(false);
	let dayRead = $state<string | null>(null);
	const readDay: SubmitFunction = () => {
		readingDay = true;
		dayRead = null;
		return async ({ result }) => {
			readingDay = false;
			if (result.type !== 'success') {
				dayRead =
					result.type === 'failure'
						? String(result.data?.message ?? 'La IA no ha podido leerla')
						: 'La IA no ha podido leerla';
				return;
			}
			const day = result.data?.delivery as string | null;
			const from = (result.data?.country as string | null) ?? null;
			if (day) expected = day;
			if (from) origin = from;
			const where = from ? ` Se envía desde ${countryName(from)} ${flagOf(from)}.` : '';
			dayRead = day
				? `Leída por la IA: compruébala antes de guardar.${where}`
				: `La página no dice cuándo llega.${where}`;
		};
	};

	/** The same page with 12 more of their purchases. */
	const moreBought = $derived.by(() => {
		const next = new URL(page.url.href);
		next.searchParams.set('compras', String((data.tracking?.untracked.length ?? 0) + 12));
		return next.pathname + next.search;
	});
	/**
	 * «¿De qué compra es?»: one or more of theirs bought lately (an order of several, in one parcel),
	 * and/or «Otra compra».
	 */
	let purchases = $state(untrack(() => [String(data.tracking?.untracked[0]?.id ?? 'otra')]));
</script>

<svelte:head><title>Enlace compartido</title></svelte:head>

{#if analyzing || readingOffer || readingOrders}<Espera>La IA está leyendo la página…</Espera>{/if}

{#if kept}
	{@const list = kept.list}
	<div class="mb-6 rounded-lg border border-emerald-500/60 bg-emerald-500/10 p-4">
		<!-- Only this is announced: not each second of the count. -->
		<div role="status">
			<p class="text-lg font-semibold">
				{kept.already
					? 'Ya estaba en la lista de deseos'
					: 'Añadido a la lista de deseos'}{kept.change ? `: ${priceChangeText(kept.change)}` : ''}
			</p>
			<p class="mb-3 text-sm text-zinc-300">
				Esta pestaña se cierra sola y vuelves a la tienda. Si prefieres quedarte en Seilide, pulsa
				«Ver la lista».
			</p>
		</div>
		<div class="flex flex-wrap gap-3">
			<button type="button" class={primary} onclick={() => backToShop(list)}
				>Volver a la tienda <span class="tabular-nums" aria-hidden="true">({left})</span></button
			>
			<a href={list} onclick={stay} class={secondary}>Ver la lista</a>
		</div>
	</div>
{/if}

<h1 class="mb-1 text-2xl font-bold">¿Qué hago con este enlace?</h1>
<p class="mb-6 truncate text-sm text-zinc-400" title={data.link}>
	{said ? `${said} · ` : ''}{data.shop ?? host}
</p>

{#if data.oldBookmark}
	<p class="mb-4 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="status">
		Tu marcador es de una versión anterior: lee peor los precios y no sabe si la página es una
		receta o un podcast. Bórralo y arrastra «📥 A Seilide» desde
		<a
			href="/ajustes?seccion=aparato#marcador"
			data-sveltekit-reload
			class="text-amber-400 hover:underline">Ajustes → Este aparato</a
		>.
	</p>
{/if}

{#if data.read && first !== 'envio'}
	<!-- Read by the computer's bookmark, in the person's own browser. -->
	<div class="mb-6 flex gap-3 rounded-lg border border-zinc-800 bg-zinc-900 p-3">
		{#if data.read.imageUrl}
			<img
				src={data.read.imageUrl}
				alt=""
				referrerpolicy="no-referrer"
				class="h-20 w-20 shrink-0 rounded-md bg-claro object-contain"
			/>
		{/if}
		<div class="min-w-0 flex-1">
			<div class="flex flex-col gap-2">
				<input
					bind:value={title}
					maxlength={MAX_WISH_TITLE}
					aria-label="Nombre"
					class="{field} py-1 text-sm"
				/>
				<div class="flex flex-wrap gap-2">
					<input
						bind:value={price}
						maxlength="20"
						placeholder="Precio: 12,30 €"
						aria-label="Precio"
						class="{field} max-w-36 py-1 text-sm"
					/>
					<!-- Beside the price it would look like another one: said. -->
					<label class="flex items-center gap-2 text-sm text-zinc-400">
						Envío
						<input
							bind:value={shipping}
							maxlength="20"
							placeholder="4,99 o gratis"
							class="{field} max-w-32 py-1 text-sm"
						/>
					</label>
				</div>
				<input
					bind:value={note}
					maxlength={MAX_WISH_NOTE}
					placeholder="Nota: talla, color…"
					aria-label="Nota"
					class="{field} py-1 text-sm"
				/>
			</div>
			{#if data.canAnalyze && pageText}
				<form method="post" action="?/analyze" use:enhance={analyze} class="mt-3">
					<input type="hidden" name="pagina" value={pageText} />
					<button class={price ? secondary : primary} disabled={analyzing || Boolean(kept)}
						>Analizar con IA</button
					>
					<p class="mt-1 text-xs text-zinc-400">
						{price
							? '¿No es el precio, o falta lo que elegiste?'
							: 'No se ha encontrado el precio.'} Le manda el texto de la página a la IA de la familia.
					</p>
				</form>
			{/if}
			{#if analyzed}<p class="mt-2 text-sm text-amber-300" role="status">{analyzed}</p>{/if}
		</div>
	</div>
{/if}

{#if form?.message}<p class="mb-4 text-sm text-red-400" role="alert">{form.message}</p>{/if}

<div class="flex flex-col gap-4">
	{#if lightOffer}
		<div class="{card} border-amber-500/60 bg-amber-500/5">
			<h2 class="flex items-center gap-2 font-semibold">
				<SectionIcon name="enchufes" class="h-6 w-6" />Es una oferta de luz
			</h2>
			{#if data.canAnalyze && pageText}
				<form
					method="post"
					action="?/offer"
					use:enhance={() => {
						readingOffer = true;
						return async ({ update }) => {
							await update();
							readingOffer = false;
						};
					}}
				>
					<input type="hidden" name="pagina" value={pageText} />
					<button class={primary} disabled={readingOffer}>Calcularla con mis facturas</button>
					<p class="mt-1 text-xs text-zinc-400">
						La IA lee sus precios en el texto de la página y se abre Energía → Simulación con ella,
						para ver lo que habrías pagado el último año. Compruébalos allí.
					</p>
				</form>
			{:else}
				<div>
					<a href="/enchufes/simulacion" class="inline-block {primary}">Abrir la Simulación</a>
					<p class="mt-1 text-xs text-zinc-400">
						Haz una captura de la oferta y, allí, «📷 Leer la oferta»: la IA rellena sus precios.
					</p>
				</div>
			{/if}
		</div>
	{/if}
	{#if shopOrders}
		<!-- A shop's orders page with no reader of its own (#756): read by the AI, to Deseos. -->
		<div class="{card} border-amber-500/60 bg-amber-500/5">
			<h2 class="flex items-center gap-2 font-semibold">
				<SectionIcon name="deseos" class="h-6 w-6" />Son mis pedidos
			</h2>
			<form
				method="post"
				action="?/orders"
				use:enhance={() => {
					readingOrders = true;
					return async ({ update }) => {
						await update();
						readingOrders = false;
					};
				}}
			>
				<input type="hidden" name="pagina" value={pageText} />
				<input type="hidden" name="url" value={data.link} />
				<button class={primary} disabled={readingOrders}>Leer los pedidos con IA</button>
				<p class="mt-1 text-xs text-zinc-400">
					La IA lee tus pedidos en el texto de la página (sin direcciones, correos ni teléfonos) y
					Seilide te enseña qué es de tu lista de deseos, para confirmarlo.
				</p>
			</form>
		</div>
	{/if}
	{#each data.order as place (place)}
		{#if place === 'deseos'}
			<form
				method="post"
				action="?/wish"
				class="{card} {marked('deseos')}"
				use:enhance={() => {
					saving = true;
					return async ({ result, update }) => {
						saving = false;
						if (data.read && result.type === 'redirect' && result.location.startsWith('/deseos?'))
							return keptFromBookmark(result.location);
						await update();
					};
				}}
			>
				<input type="hidden" name="url" value={data.link} />
				<input type="hidden" name="texto" value={data.text} />
				{#if data.read}
					<input type="hidden" name="titulo" value={title} />
					<input type="hidden" name="precio" value={price} />
					<input type="hidden" name="envio" value={shipping} />
					<input type="hidden" name="nota" value={note} />
					<input type="hidden" name="foto" value={data.read.foto} />
				{/if}
				<h2 class="flex items-center gap-2 font-semibold">
					<SectionIcon name="deseos" class="h-6 w-6" />A la lista de deseos
				</h2>
				<div class="flex flex-wrap items-center gap-2">
					{#if data.people.length > 1}
						<label class="text-sm text-zinc-400">
							De
							<select name="persona" bind:value={forWhom} class="{select} ml-1">
								{#each data.people as p (p.id)}
									<option value={p.id}>{p.me ? 'mí' : p.name}</option>
								{/each}
							</select>
						</label>
					{:else}
						<input type="hidden" name="persona" value={forWhom} />
					{/if}
					<button class={button('deseos')} disabled={saving || Boolean(kept)}
						>{saving ? 'Leyendo la página…' : 'Guardar en deseos'}</button
					>
				</div>
			</form>
		{:else if place === 'envio' && data.tracking}
			{@const t = data.tracking}
			<form method="post" action="?/tracking" class="{card} {marked('envio')}">
				<input type="hidden" name="url" value={t.url} />
				<h2 class="flex items-center gap-2 font-semibold">
					<SectionIcon name="deseos" class="h-6 w-6" />Es el seguimiento de un pedido{t.carrier
						? ` · ${t.carrier}`
						: ''}
				</h2>
				<fieldset class="flex flex-col gap-2">
					<legend class="mb-1 text-sm text-zinc-400">
						¿De qué compra es? <span class="text-xs">(varias, si llegan juntas)</span>
					</legend>
					{#each t.untracked as w (w.id)}
						<label class="flex items-start gap-2 text-sm">
							<input
								type="checkbox"
								name="compra"
								value={String(w.id)}
								bind:group={purchases}
								class="mt-1"
							/>
							<span
								>{w.title}<span class="text-zinc-400">
									· {w.shop} · {seenOn(`${w.on}T12:00:00`)}</span
								></span
							>
						</label>
					{/each}
					{#if t.more}
						<a
							href={moreBought}
							data-sveltekit-noscroll
							data-sveltekit-replacestate
							class="ml-6 text-sm text-amber-400 hover:underline">Ver más compras</a
						>
					{/if}
					<label class="flex items-start gap-2 text-sm">
						<input type="checkbox" name="compra" value="otra" bind:group={purchases} class="mt-1" />
						<span>Otra compra, que no estaba en Deseos</span>
					</label>
					{#if purchases.includes('otra')}
						<div class="ml-6 flex flex-wrap gap-2">
							<input
								name="titulo"
								required
								maxlength={MAX_WISH_TITLE}
								placeholder="Qué es: cargador del portátil"
								aria-label="Qué es"
								class="{field} min-w-0 flex-1 py-1 text-sm"
							/>
							<input
								name="tienda"
								maxlength="100"
								placeholder="Tienda (si quieres)"
								aria-label="Tienda"
								class="{field} max-w-48 py-1 text-sm"
							/>
						</div>
					{/if}
				</fieldset>
				<label class="flex flex-wrap items-center gap-2 text-sm text-zinc-400">
					Llega el
					<input type="date" name="llega" bind:value={expected} class="{field} py-1 text-sm" />
					{#if origin}<input type="hidden" name="origen" value={origin} />{/if}
					<span class="text-xs">(si lo dice)</span>
				</label>
				<div>
					<button class={button('envio')}>Guardar el seguimiento</button>
					<p class="mt-1 text-xs text-zinc-400">
						Sale en Deseos → «En camino», con «Ver el envío», hasta que digas que ha llegado.
					</p>
				</div>
			</form>
			{#if data.canAnalyze && pageText}
				<!-- Apart: a form can hold no other. Its day fills «Llega el» above. -->
				<form method="post" action="?/delivery" use:enhance={readDay} class="-mt-2 px-4">
					<input type="hidden" name="pagina" value={pageText} />
					<button class={secondary} disabled={readingDay}
						>{readingDay ? 'Leyendo…' : 'Leer la fecha con IA'}</button
					>
					<p class="mt-1 text-xs text-zinc-400">
						Le manda el texto de esta página a la IA de la familia.
					</p>
					{#if dayRead}<p class="mt-1 text-sm text-amber-300" role="status">{dayRead}</p>{/if}
				</form>
			{/if}
		{:else if place === 'receta'}
			<div class="{card} {marked('receta')}">
				<h2 class="flex items-center gap-2 font-semibold">
					<SectionIcon name="recetas" class="h-6 w-6" />Es una receta
				</h2>
				<div>
					<a
						href="/recetas?url={encodeURIComponent(data.link)}"
						class="inline-block {button('receta')}">Guardar en Recetas</a
					>
				</div>
			</div>
		{:else if place === 'podcast' && data.podcast}
			{@const pod = data.podcast}
			<div class="{card} {marked('podcast')}">
				<h2 class="flex items-center gap-2 font-semibold">
					<SectionIcon name="radio" class="h-6 w-6" />Es un podcast
				</h2>
				<div class="flex items-center gap-3">
					{#if pod.imageUrl}
						<img
							src={pod.imageUrl}
							alt=""
							referrerpolicy="no-referrer"
							class="h-14 w-14 shrink-0 rounded-md object-cover"
						/>
					{/if}
					<p class="min-w-0 flex-1 font-medium">{pod.title}</p>
				</div>
				{#if pod.followed}
					<p class="text-sm" role="status">
						Ya lo tienes.
						<a href="/radio/podcasts/{pod.followed}" class="text-amber-400 hover:underline"
							>Verlo en Podcasts</a
						>
					</p>
				{:else}
					<form
						method="post"
						action="?/podcast"
						use:enhance={() => {
							following = true;
							return async ({ update }) => {
								await update();
								following = false;
							};
						}}
					>
						<input type="hidden" name="feed" value={pod.feedUrl} />
						<button class={button('podcast')} disabled={following}
							>{following ? 'Leyendo sus episodios…' : 'Suscribirme al podcast'}</button
						>
					</form>
				{/if}
			</div>
		{:else if place === 'notas'}
			<form method="post" action="?/note" class="{card} {marked('notas')}">
				<input type="hidden" name="url" value={data.link} />
				<input type="hidden" name="titulo" value={data.read ? title : said} />
				<h2 class="flex items-center gap-2 font-semibold">
					<SectionIcon name="notas" class="h-6 w-6" />Para leerlo luego
				</h2>
				<div>
					<button class={button('notas')}>Guardar en Notas</button>
					<p class="mt-1 text-xs text-zinc-400">Su nombre y el enlace, solo para ti.</p>
				</div>
			</form>
		{/if}
	{/each}

	{#if data.messages}
		<div class="{card} border-zinc-800">
			<h2 class="flex items-center gap-2 font-semibold">
				<SectionIcon name="mensajes" class="h-6 w-6" />Mandarlo a alguien
			</h2>
			<div>
				<a
					href="/mensajes?{new URLSearchParams({
						enlace: data.link,
						texto: data.text,
						...(data.read ? { titulo: title, precio: price, foto: data.read.foto } : {})
					})}"
					class="inline-block {secondary}">Mandar por Mensajes</a
				>
			</div>
		</div>
	{/if}
</div>
