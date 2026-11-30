<script lang="ts">
	import EnchufesTabs from '#lib/components/EnchufesTabs.svelte';
	import Espera from '#lib/components/Espera.svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { billDays } from 'comun/bills.ts';
	import { smallerPhoto } from 'comun/receipt-photo.ts';
	import { euros } from 'comun/expenses.ts';
	import type { TariffOffer } from 'comun/bill-simulation.ts';
	import { primary, select } from '#lib/styles.ts';
	import type { PageProps } from './$types';

	/**
	 * Energía → Simulación (#232, «¿Y si…?» in Dinero before): each light bill with the tariff it
	 * says and with up to two typed in or read from the offer, what the companies play with (a
	 * promotion, the power, a monthly fee) and moving punta to valle; the last year's sums
	 * (bill-simulation.ts).
	 */
	let { data }: PageProps = $props();
	const sim = $derived(data.simulation);
	const own = $derived(data.own);
	/** Where «Tu tarifa» is in the results: first, when the bills say it. */
	const ownIndex = $derived(own ? 0 : -1);

	const price = (n: number, digits = 4) =>
		n.toLocaleString('es-ES', { maximumFractionDigits: digits });
	const energyText = (e: TariffOffer['energy']) =>
		e.kind === 'fijo'
			? `${price(e.price)} €/kWh a todas horas`
			: `punta ${price(e.P1)}, llano ${price(e.P2)}, valle ${price(e.P3)} €/kWh`;

	const shortDay = (day: string) =>
		new Date(`${day}T12:00:00Z`).toLocaleDateString('es-ES', {
			day: 'numeric',
			month: 'short',
			year: '2-digit',
			timeZone: 'UTC'
		});

	/** Against «Tu tarifa» worked out the same way: what changing would have saved (green) or cost. */
	function diff(cents: number | null, base: number | null) {
		if (cents === null || base === null) return null;
		const d = cents - base;
		return { text: `${d > 0 ? '+' : d < 0 ? '−' : '±'}${euros(Math.abs(d))}`, cheaper: d < 0 };
	}

	/** The latest bill that could be worked out with its own tariff: how near the sum is. */
	const check = $derived.by(() => {
		if (ownIndex < 0) return null;
		const b = sim.bills.find((x) => x.offers[ownIndex]?.cents !== null);
		return b ? { paid: b.paid, worked: b.offers[ownIndex]!.cents! } : null;
	});

	const asked = $derived(data.asked as Record<string, string>);
	const value = (key: string) => asked[key] ?? '';
	const defaultPower = (p: 'P1' | 'P2') => (own ? price(own.powerPrice[p], 6) : '');
	let kinds = $state<Record<string, string>>({});
	const kindOf = (prefix: string) => kinds[prefix] ?? (asked[`${prefix}tipo`] || 'fijo');

	/** The power an offer asks for, under what the bills say was demanded: it would have tripped. */
	function trips(offer: TariffOffer) {
		const d = data.demand;
		if (!offer.power || !d) return null;
		const over = (['P1', 'P2'] as const).filter((p) => d[p] !== null && offer.power![p] < d[p]!);
		return over.length ? Math.max(...over.map((p) => d[p]!)) : null;
	}

	/** «📷 Leer la oferta»: what the AI reads in it, into that offer's fields, and calculated. */
	let reading = $state(false);
	let readProblem = $state<string | null>(null);
	async function readOffer(prefix: string, input: HTMLInputElement) {
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		reading = true;
		readProblem = null;
		const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
		const body = new FormData();
		body.set(
			'fichero',
			isPdf ? file : await smallerPhoto(file),
			isPdf ? 'oferta.pdf' : 'oferta.jpg'
		);
		body.set('oferta', prefix);
		const res = await fetch('/enchufes/simulacion/leer', { method: 'POST', body }).catch(
			() => null
		);
		const read = await res?.json().catch(() => null);
		reading = false;
		if (!res?.ok) return void (readProblem = read?.message ?? 'Sin conexión');
		const q = new URLSearchParams(page.url.search);
		for (const key of [...q.keys()]) if (key.startsWith(prefix)) q.delete(key);
		for (const [key, v] of Object.entries(read as Record<string, string>)) q.set(key, v);
		delete kinds[prefix];
		await goto(`?${q}`, { reset: false });
		document.getElementById('resultados')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
	}

	/** The slider: what was calculated, until it is moved. */
	let shift = $derived(data.shift);

	const input =
		'w-full rounded-md border-zinc-700 bg-zinc-900 py-1 text-sm text-zinc-100 focus:border-amber-400 focus:ring-amber-400';
</script>

<svelte:head>
	<title>Simulación · Energía · Seilide</title>
</svelte:head>

{#if reading}<Espera>Leyendo la oferta…</Espera>{/if}

<EnchufesTabs current="simulacion" />

<div class="mx-auto max-w-3xl">
	<h1 class="mb-1 text-2xl font-bold">¿Y si…?</h1>
	<p class="mb-6 text-sm text-zinc-400">
		Cuánto habrías pagado de luz con otra tarifa, con lo que dicen tus <a
			href="/gastos/facturas?tipo=Luz"
			class="text-amber-400 hover:underline">facturas</a
		>: lo consumido (en punta, llano y valle) y la potencia contratada, con el contador, el bono
		social y los impuestos. Pon los precios de una oferta sin impuestos, como vienen en las
		comparativas, o haz una foto o una captura de la oferta y la IA los rellena.
	</p>

	{#if !sim.bills.length}
		<p class="text-zinc-400">
			Sin facturas de la luz todavía: sube alguna en Gastos y aquí se calcula con ellas.
		</p>
	{:else}
		<section class="mb-6 rounded-lg bg-zinc-900 p-4 text-sm">
			<h2 class="text-zinc-400">Tu tarifa, como dice la última factura</h2>
			{#if own}
				<p class="mt-1">
					{energyText(own.energy)}; potencia {price(own.powerPrice.P1, 6)} y {price(
						own.powerPrice.P2,
						6
					)} €/kW·día (punta y valle).
				</p>
				{#if check}
					<p class="mt-1 text-xs text-zinc-500">
						Calculada así, la última sale {euros(check.worked)}, y pagaste {euros(check.paid)}: la
						diferencia es lo que tu compañía suma o descuenta aparte (cuotas, seguros, descuentos).
					</p>
				{/if}
			{:else}
				<p class="mt-1 text-zinc-400">
					Tus facturas no dicen el precio de la energía y de la potencia: con una leída de nuevo,
					sí. Las ofertas se calculan igual.
				</p>
			{/if}
		</section>

		<form method="get" class="mb-8 grid gap-4 sm:grid-cols-2">
			{#each ['a_', 'b_'] as prefix (prefix)}
				<fieldset class="space-y-2 rounded-lg border border-zinc-800 p-4 text-sm">
					<legend class="px-1 font-semibold">{prefix === 'a_' ? 'Oferta A' : 'Oferta B'}</legend>
					{#if data.canRead}
						<label
							class="inline-flex cursor-pointer items-center rounded-md bg-zinc-800 px-3 py-1.5 text-sm hover:bg-zinc-700"
							>📷 Leer la oferta
							<input
								type="file"
								accept="image/*,application/pdf,.pdf"
								class="sr-only"
								onchange={(e) => readOffer(prefix, e.currentTarget)}
							/></label
						>
					{/if}
					<input
						name="{prefix}nombre"
						value={value(`${prefix}nombre`)}
						placeholder="Su nombre (opcional)"
						maxlength="40"
						class={input}
					/>
					<div class="flex gap-3">
						{#each [['fijo', 'Precio fijo'], ['periodos', 'Por periodos']] as [k, label] (k)}
							<label class="flex items-center gap-1">
								<input
									type="radio"
									name="{prefix}tipo"
									value={k}
									checked={kindOf(prefix) === k}
									onchange={() => (kinds[prefix] = k)}
								/>
								{label}
							</label>
						{/each}
					</div>
					{#if kindOf(prefix) === 'periodos'}
						<div class="grid grid-cols-3 gap-2">
							{#each [['p1', 'Punta'], ['p2', 'Llano'], ['p3', 'Valle']] as [p, label] (p)}
								<label class="text-xs text-zinc-400"
									>{label} €/kWh
									<input
										name="{prefix}{p}"
										inputmode="decimal"
										value={value(`${prefix}${p}`)}
										class={input}
									/></label
								>
							{/each}
						</div>
					{:else}
						<label class="block text-xs text-zinc-400"
							>Energía €/kWh
							<input
								name="{prefix}precio"
								inputmode="decimal"
								value={value(`${prefix}precio`)}
								placeholder="0,12"
								class={input}
							/></label
						>
					{/if}
					<div class="grid grid-cols-3 items-end gap-2">
						<label class="text-xs text-zinc-400"
							>Potencia punta
							<input
								name="{prefix}pp1"
								inputmode="decimal"
								value={value(`${prefix}pp1`) || defaultPower('P1')}
								class={input}
							/></label
						>
						<label class="text-xs text-zinc-400"
							>Potencia valle
							<input
								name="{prefix}pp2"
								inputmode="decimal"
								value={value(`${prefix}pp2`) || defaultPower('P2')}
								class={input}
							/></label
						>
						<select name="{prefix}unidad" aria-label="Precio de la potencia por" class={select}>
							{#each [['dia', '€/kW·día'], ['mes', '€/kW·mes'], ['año', '€/kW·año']] as [u, label] (u)}
								<option value={u} selected={(asked[`${prefix}unidad`] || 'dia') === u}
									>{label}</option
								>
							{/each}
						</select>
					</div>
					<div class="grid grid-cols-3 gap-2">
						<label class="text-xs text-zinc-400"
							>kW punta
							<input
								name="{prefix}kw1"
								inputmode="decimal"
								value={value(`${prefix}kw1`)}
								placeholder="los tuyos"
								class={input}
							/></label
						>
						<label class="text-xs text-zinc-400"
							>kW valle
							<input
								name="{prefix}kw2"
								inputmode="decimal"
								value={value(`${prefix}kw2`)}
								placeholder="los tuyos"
								class={input}
							/></label
						>
						<label class="text-xs text-zinc-400"
							>Cuota €/mes
							<input
								name="{prefix}cuota"
								inputmode="decimal"
								value={value(`${prefix}cuota`)}
								placeholder="0"
								title="De la tarifa, y de lo que venden con ella: un mantenimiento, un seguro"
								class={input}
							/></label
						>
					</div>
					<div class="grid grid-cols-3 items-end gap-2">
						<label class="col-span-2 text-xs text-zinc-400"
							>Promoción: % menos en la energía
							<input
								name="{prefix}promo"
								inputmode="decimal"
								value={value(`${prefix}promo`)}
								placeholder="0"
								class={input}
							/></label
						>
						<label class="text-xs text-zinc-400"
							>Los primeros meses
							<input
								name="{prefix}meses"
								inputmode="numeric"
								value={value(`${prefix}meses`)}
								placeholder="12"
								class={input}
							/></label
						>
					</div>
				</fieldset>
			{/each}
			<fieldset class="space-y-2 rounded-lg border border-zinc-800 p-4 text-sm sm:col-span-2">
				<legend class="px-1 font-semibold">Mover consumo al valle</legend>
				<label class="flex items-center gap-3">
					<input
						type="range"
						name="mover"
						min="0"
						max="100"
						step="5"
						bind:value={shift}
						class="flex-1 accent-amber-500"
					/>
					<span class="w-12 text-right tabular-nums">{shift} %</span>
				</label>
				<p class="text-xs text-zinc-500">
					Lo que gastas en punta (de 10 a 14 y de 18 a 22 entre semana) que pasarías al valle (de
					noche y los fines de semana): la lavadora, el lavavajillas, el termo. Solo cambia las
					tarifas por periodos: con un precio fijo, el kWh cuesta lo mismo a cualquier hora.
				</p>
			</fieldset>
			<div class="flex flex-wrap items-center gap-3 sm:col-span-2">
				<button class={primary}>Calcular</button>
				{#if readProblem}<span class="text-sm text-red-400">{readProblem}</span>{/if}
			</div>
		</form>

		{#if data.offers.length}
			<section class="mb-8 scroll-mt-[calc(var(--header-h,0px)+1rem)]" id="resultados">
				<h2 class="mb-2 font-semibold">El último año</h2>
				<p class="mb-3 text-sm text-zinc-400">
					{sim.year.bills}
					{sim.year.bills === 1 ? 'factura' : 'facturas'}, {sim.year.days} días{#if sim.year.days < 330}:
						con más facturas subidas, el año sale entero{/if}. Pagado: {euros(sim.year.paid)}.
				</p>
				<ul class="grid gap-2 sm:grid-cols-3">
					{#each data.offers as offer, i (i)}
						{@const total = sim.year.offers[i] ?? null}
						{@const d = i === ownIndex ? null : diff(total, sim.year.offers[ownIndex] ?? null)}
						<li class="rounded-lg bg-zinc-900 p-3 text-sm">
							<span class="block text-zinc-400">{offer.name}</span>
							<span class="block text-lg font-semibold tabular-nums"
								>{total === null ? '—' : euros(total)}</span
							>
							{#if d}
								<span class={d.cheaper ? 'text-green-400' : 'text-amber-400'}
									>{d.text} {d.cheaper ? 'menos' : 'más'}</span
								>
							{:else if total === null}
								<span class="text-xs text-zinc-500">alguna factura no dice lo necesario</span>
							{/if}
							{#if sim.year.withPromo[i] != null && offer.promo}
								{@const promo = sim.year.withPromo[i]!}
								{@const pd = diff(promo, sim.year.offers[ownIndex] ?? null)}
								<span class="mt-2 block text-xs text-zinc-400"
									>El primer año, con el {offer.promo.percent} % {offer.promo.months}
									{offer.promo.months === 1 ? 'mes' : 'meses'}:
									<span class="text-zinc-200 tabular-nums">{euros(promo)}</span>{#if pd}, <span
											class={pd.cheaper ? 'text-green-400' : 'text-amber-400'}>{pd.text}</span
										>{/if}. Después, lo de arriba.</span
								>
							{/if}
							{#if trips(offer) !== null}
								{@const kw = trips(offer)!}
								<span class="mt-2 block text-xs text-amber-400"
									>⚠ Tus facturas dicen que llegaste a {price(kw, 2)} kW: con {price(
										offer.power!.P1,
										2
									)} y {price(offer.power!.P2, 2)} kW habría saltado la luz alguna vez.</span
								>
							{/if}
						</li>
					{/each}
				</ul>
				{#if data.ownUnmoved !== null && sim.year.offers[ownIndex] != null}
					{@const saved = data.ownUnmoved - sim.year.offers[ownIndex]!}
					<p class="mt-3 text-sm text-zinc-400">
						Con tu tarifa, mover el {data.shift} % de la punta al valle te ahorra
						<span class="text-green-400">{euros(saved)}</span> al año.
					</p>
				{:else if data.shift}
					<p class="mt-3 text-sm text-zinc-400">
						Con el {data.shift} % movido al valle en las tarifas por periodos.
					</p>
				{/if}
			</section>

			<section class="mb-8 overflow-x-auto">
				<h2 class="mb-2 font-semibold">Factura a factura</h2>
				<table class="w-full text-sm">
					<thead class="text-left text-xs text-zinc-500">
						<tr>
							<th class="py-1 pr-2 font-normal">Periodo</th>
							<th class="py-1 pr-2 text-right font-normal">Pagado</th>
							{#each data.offers as offer, i (i)}
								<th class="py-1 pr-2 text-right font-normal">{offer.name}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each sim.bills as b (b.id)}
							<tr class="border-t border-zinc-800">
								<td class="py-1.5 pr-2"
									>{shortDay(b.periodStart)} – {shortDay(b.periodEnd)}
									<span class="text-xs text-zinc-500">· {billDays(b)} d</span></td
								>
								<td class="py-1.5 pr-2 text-right tabular-nums">{euros(b.paid)}</td>
								{#each b.offers as r, i (i)}
									<td class="py-1.5 pr-2 text-right tabular-nums" title={r.missing ?? undefined}
										>{r.cents === null ? '—' : euros(r.cents)}</td
									>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
				<p class="mt-2 text-xs text-zinc-500">
					«—»: esa factura no dice lo necesario (lo consumido en cada periodo, o la potencia). Las
					diferencias son frente a tu tarifa calculada igual, no frente a lo pagado.
				</p>
			</section>
		{/if}
	{/if}
</div>
