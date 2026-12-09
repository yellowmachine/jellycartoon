<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import { EXPENSE_CATEGORIES, euros, monthOf } from 'comun/expenses.ts';
	import { sameText, type LooksSame } from 'comun/page-notices.ts';
	import { choiceOf, type Proposal, type ProposedOrder } from '#lib/shop-orders.ts';
	import { field, primary, secondary, section, select } from '#lib/styles.ts';
	import { amountField, togetherTotal } from '#lib/wishes.ts';
	import type { PageProps } from './$types';

	/**
	 * Amazon's «Mis pedidos», brought by «📥 A Seilide» (#756): which of its orders' products are
	 * wishes and what would change, to be confirmed. The orders come after the `#`, which is taken
	 * off the address once read.
	 */
	let { data }: PageProps = $props();

	let raw = $state('');
	let orders = $state<ProposedOrder[] | null>(null);
	let loading = $state(true);
	let problem = $state<string | null>(null);
	let saving = $state(false);
	let repeated = $state<LooksSame | null>(null);
	/** Each choice (lib/shop-orders.ts choiceOf), on or off. */
	let chosen = $state<Record<string, boolean>>({});
	let toDinero = $state(true);
	let category = $state('Otros');
	/** What was paid for each order, as written; not touched, worked out. */
	let prices = $state<Record<string, string>>({});

	onMount(async () => {
		const hash = location.hash;
		if (hash.startsWith('#pedidos=')) {
			try {
				raw = decodeURIComponent(hash.slice('#pedidos='.length));
			} catch {
				raw = '';
			}
			replaceState(page.url.pathname, {});
		}
		if (!raw) {
			loading = false;
			return;
		}
		const body = new FormData();
		body.set('pedidos', raw);
		try {
			const res = await fetch('?/read', {
				method: 'POST',
				body,
				headers: { 'x-sveltekit-action': 'true' }
			});
			const result = deserialize(await res.text());
			if (result.type === 'success') {
				orders = (result.data?.orders ?? []) as ProposedOrder[];
				for (const p of proposals(orders)) {
					const c = choiceOf(p);
					if (c) chosen[c] = p.kind === 'comprar' ? p.chosen : p.kind === 'actualizar';
				}
			} else
				problem =
					result.type === 'failure'
						? String(result.data?.message ?? 'No se han podido leer los pedidos')
						: 'No se han podido leer los pedidos';
		} catch {
			problem = 'No se han podido leer los pedidos';
		}
		loading = false;
	});

	const proposals = (list: ProposedOrder[]) =>
		list.flatMap((o) => o.shipments.flatMap((s) => s.products.flatMap((p) => p.proposals)));
	const isOn = (p: Proposal) => {
		const c = choiceOf(p);
		return c !== null && Boolean(chosen[c]);
	};

	/** The wishes of an order chosen to be bought; with its price on the page, if it says it. */
	const buysOf = (o: ProposedOrder) =>
		o.shipments.flatMap((s) =>
			s.products.flatMap((p) =>
				p.proposals.flatMap((x) =>
					x.kind === 'comprar' && isOn(x)
						? [
								p.priceCents !== null
									? {
											...x.wish,
											priceCents: p.priceCents,
											currency: 'EUR',
											shippingCents: null,
											extraCents: null
										}
									: x.wish
							]
						: []
				)
			)
		);
	/** All its products are wishes being bought: what was paid is its total; else their prices. */
	const allBought = (o: ProposedOrder) =>
		o.shipments.every((s) =>
			s.products.every((p) => p.proposals.some((x) => x.kind === 'comprar' && isOn(x)))
		);
	const paidOf = (o: ProposedOrder) => (allBought(o) ? o.totalCents : togetherTotal(buysOf(o)));

	const shortDay = (day: string) =>
		new Date(`${day}T12:00:00Z`).toLocaleDateString('es-ES', {
			day: 'numeric',
			month: 'short',
			timeZone: 'UTC'
		});
	const whose = (w: { me: boolean; person: string }) => (w.me ? 'tu lista' : `la de ${w.person}`);
	const deliveryText = (d: { expected: string | null; received: string | null } | null) =>
		d?.received
			? `ha llegado el ${shortDay(d.received)}`
			: d?.expected
				? `llega el ${shortDay(d.expected)}`
				: '';

	const anything = $derived(orders !== null && proposals(orders).some((p) => isOn(p)));
	const nothingFound = $derived(
		orders !== null && !proposals(orders).some((p) => p.kind !== 'otra')
	);
	const changed = () => (repeated = null);
	/** «Amazon», «IberLibro»: the shops of the orders. */
	const shops = $derived(orders ? [...new Set(orders.map((o) => o.shop))].join(' y ') : '');
</script>

<svelte:head>
	<title>Pedidos · Deseos · Seilide</title>
</svelte:head>

<h1 class="mb-1 flex items-center gap-2 text-2xl font-bold">
	<SectionIcon name="deseos" class="h-7 w-7" />Pedidos{shops ? ` de ${shops}` : ''}
</h1>
<p class="mb-4 text-sm text-zinc-400">
	Lo que tus pedidos cambiarían en Deseos. Nada se guarda hasta que pulses «Guardar».
</p>

{#if loading}
	<p class="text-zinc-400">Mirando tus pedidos…</p>
{:else if problem}
	<p class="text-red-400" role="alert">{problem}</p>
{:else if !orders}
	<section class={section}>
		<p class="text-sm text-zinc-300">
			Abre la página de tus pedidos en la tienda (en Amazon o IberLibro, «Mis pedidos») y pulsa el
			marcador «📥 A Seilide»: Seilide busca sus productos en la lista de deseos para marcarlos como
			comprados, con su entrega y su seguimiento. En otras tiendas, la IA lee la página si se lo
			pides.
		</p>
		<a
			href="/ajustes?seccion=aparato#marcador"
			class="mt-2 inline-block text-sm text-amber-400 hover:underline">¿No tienes el marcador?</a
		>
	</section>
{:else if !orders.length}
	<p class="text-zinc-400">
		No se ha encontrado ningún pedido en esa página. ¿Era la de tus pedidos, con los pedidos ya
		cargados?
	</p>
{:else}
	{#if nothingFound}
		<p class="mb-4 text-sm text-zinc-400">
			Ninguno de estos productos está en la lista de deseos. Puedes seguir la entrega de los que
			vienen en camino como «Otra compra».
		</p>
	{/if}
	<form
		method="post"
		action="?/apply"
		use:enhance={() => {
			saving = true;
			problem = null;
			return async ({ result, update }) => {
				saving = false;
				if (result.type === 'failure' && result.data?.repeated)
					repeated = result.data.repeated as LooksSame;
				else if (result.type === 'failure')
					problem = String(result.data?.message ?? 'No se pudo guardar');
				else await update();
			};
		}}
	>
		<input type="hidden" name="pedidos" value={raw} />
		{#if repeated}<input type="hidden" name="igual" value="1" />{/if}
		{#each orders as o (o.number)}
			{@const buys = buysOf(o)}
			<section class="{section} mb-4">
				<h2 class="mb-2 text-sm text-zinc-400">
					Pedido del {shortDay(o.day!)}{o.totalCents !== null ? ` · ${euros(o.totalCents)}` : ''}
				</h2>
				{#each o.shipments as s, si (si)}
					<div class="mb-3">
						<p class="text-sm font-semibold">
							{s.said || 'Sin estado'}
							{#if s.note}<span class="font-normal text-zinc-400"> · {s.note}</span>{/if}
						</p>
						<ul class="mt-1 space-y-2">
							{#each s.products as p, pi (pi)}
								<li class="text-sm">
									<p class="truncate text-zinc-400" title={p.title}>
										{p.title}{p.priceCents !== null ? ` · ${euros(p.priceCents)}` : ''}
									</p>
									{#each p.proposals as x, xi (xi)}
										{@const c = choiceOf(x)}
										{#if x.kind === 'al-dia'}
											<p class="text-xs text-zinc-500">
												«{x.wish.title}», de {whose(x.wish)}: ya está al día.
											</p>
										{:else if c}
											<label class="mt-1 flex items-start gap-2">
												<input
													type="checkbox"
													name="elegido"
													value={c}
													bind:checked={() => Boolean(chosen[c]), (v) => (chosen[c] = v)}
													onchange={changed}
													class="mt-0.5"
												/>
												<span>
													{#if x.kind === 'comprar'}
														{x.guess ? '¿Es este? ' : ''}Marcar como comprado «{x.wish.title}», de {whose(
															x.wish
														)}{deliveryText(s.delivery)
															? `; ${deliveryText(s.delivery)}`
															: ''}{s.tracking ? ', con su seguimiento' : ''}.
													{:else if x.kind === 'actualizar'}
														«{x.wish.title}», de {whose(x.wish)}: {deliveryText(s.delivery) ||
															'nuevo seguimiento'}{x.was.expected &&
														!s.delivery?.received &&
														x.was.expected !== s.delivery?.expected
															? ` (antes, el ${shortDay(x.was.expected)})`
															: ''}.
													{:else}
														Seguir su entrega como «Otra compra»{deliveryText(s.delivery)
															? `: ${deliveryText(s.delivery)}`
															: ''}.
													{/if}
												</span>
											</label>
										{/if}
									{/each}
									{#if !p.proposals.length}
										<p class="text-xs text-zinc-500">No está en la lista de deseos.</p>
									{/if}
								</li>
							{/each}
						</ul>
					</div>
				{/each}
				{#if toDinero && buys.length}
					{@const worked = paidOf(o)}
					<label class="mt-2 block w-40 text-xs text-zinc-400">
						Pagado (€)
						<input
							name="precio-{o.number}"
							inputmode="decimal"
							placeholder="12,30"
							bind:value={
								() => prices[o.number] ?? amountField(worked), (v) => (prices[o.number] = v)
							}
							oninput={changed}
							class="{field} mt-1 py-1 text-sm"
						/>
					</label>
					{#if !allBought(o) && o.totalCents !== null}
						<p class="mt-1 text-xs text-zinc-400">
							El pedido trae más cosas ({euros(o.totalCents)} en total): pon lo que es de {buys.length ===
							1
								? 'este deseo'
								: 'estos deseos'}.
						</p>
					{/if}
					{#if buys.some((w) => w.secret)}
						<p class="mt-1 text-xs text-amber-200">
							Hay un regalo: en Dinero la familia verá la tienda y el importe, no qué es.
						</p>
					{/if}
				{/if}
			</section>
		{/each}

		<div class="flex flex-wrap items-end gap-4">
			<label class="flex items-center gap-2 text-sm">
				<input type="checkbox" name="dinero" value="1" bind:checked={toDinero} />
				Apuntar en Dinero lo comprado (un gasto por pedido)
			</label>
			{#if toDinero}
				<label class="text-xs text-zinc-400">
					Categoría
					<select name="categoria" bind:value={category} class="{select} mt-1 block">
						{#each EXPENSE_CATEGORIES as c (c)}<option>{c}</option>{/each}
					</select>
				</label>
			{/if}
		</div>
		{#if repeated}
			<div
				class="mt-3 rounded-md border border-amber-500/40 bg-amber-950/40 p-2 text-xs"
				role="alert"
			>
				<p class="text-amber-200">{sameText(repeated, data.today)} ¿Lo guardo igual?</p>
				<a
					href="/gastos?mes={monthOf(repeated.date)}&gasto={repeated.id}"
					target="_blank"
					class="text-amber-400 hover:underline">Ver el otro</a
				>
			</div>
		{/if}
		{#if problem}<p class="mt-3 text-red-400" role="alert">{problem}</p>{/if}
		<div class="mt-4 flex flex-wrap gap-2">
			<button class={primary} disabled={saving || !anything}
				>{saving ? 'Guardando…' : repeated ? 'Guardar igual' : 'Guardar'}</button
			>
			<a href="/deseos" class={secondary}>Cancelar</a>
		</div>
	</form>
{/if}
