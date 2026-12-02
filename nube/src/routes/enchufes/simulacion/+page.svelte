<script lang="ts">
	import GuideLink from '#lib/components/GuideLink.svelte';
	import EnchufesTabs from '#lib/components/EnchufesTabs.svelte';
	import Espera from '#lib/components/Espera.svelte';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { PLUG_KINDS } from '#lib/plugs.ts';
	import { defaultLoad, movable, PLUG_LOADS, LEARN_DAYS, type PlugLoad } from '#lib/plug-load.ts';
	import { page } from '$app/state';
	import { aiReady } from '#lib/ai-state.ts';
	import { billDays } from 'comun/bills.ts';
	import { smallerPhoto } from 'comun/receipt-photo.ts';
	import { euros } from 'comun/expenses.ts';
	import type { TariffOffer } from 'comun/bill-simulation.ts';
	import { removeOffer, SLOTS, slotName, WAITING } from '#lib/simulation-offers.ts';
	import { primary, secondary, select } from '#lib/styles.ts';
	import type { PageProps } from './$types';

	/**
	 * Energía → Simulación (#232, «¿Y si…?» in Dinero before): each light bill with the tariff it
	 * says and with up to two typed in or read from the offer, what the companies play with (a
	 * promotion, the power, a monthly fee) and moving punta to valle; the last year's sums
	 * (bill-simulation.ts).
	 */
	let { data, form }: PageProps = $props();
	/** The kept one asked «¿Borrar?» about. */
	let forgetting = $state<number | null>(null);
	let saving = $state(false);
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
		await showResults(q);
	}

	/**
	 * Worked out with what `q` asks: its address (a link to share), without going back to the top
	 * as a navigation does, and down to the results.
	 */
	async function showResults(q: URLSearchParams) {
		await goto(`?${q}`, { reset: false });
		document.getElementById('resultados')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
	}

	/** The form as a GET's query. */
	function formQuery(form: HTMLFormElement) {
		const q = new URLSearchParams();
		for (const [key, v] of new FormData(form)) if (typeof v === 'string') q.append(key, v);
		return q;
	}

	/** «Calcular»: the form as a GET's address, with the page where it was, and the results. */
	function calculate(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault();
		void showResults(formQuery(e.currentTarget));
	}

	/**
	 * The offers (#669): those begun, A to D, and the ones opened empty with «+ Añadir oferta»; at
	 * least A, to type one in.
	 */
	let opened = $state<string[]>([]);
	const shown = $derived.by(() => {
		const list: string[] = SLOTS.filter((s) => data.slots.includes(s) || opened.includes(s));
		return list.length ? list : ['a_'];
	});
	let offersForm = $state<HTMLFormElement>();
	function addSlot() {
		const free = SLOTS.find((s) => !shown.includes(s));
		// The ones shown stay (the empty A too), and one more.
		if (free) opened = [...new Set([...opened, ...shown, free])];
	}
	/** ✕: an offer begun, taken off (what else was typed, kept) and calculated; an empty one, hidden. */
	function removeSlot(prefix: string) {
		opened = opened.filter((s) => s !== prefix);
		if (!(data.slots as string[]).includes(prefix) || !offersForm) return;
		void showResults(new URLSearchParams(removeOffer(formQuery(offersForm).toString(), prefix)));
	}
	/** The offer waiting for a free one, let go. */
	function dropWaiting() {
		if (!offersForm) return;
		const q = formQuery(offersForm);
		for (const key of [...q.keys()]) if (key.startsWith(WAITING)) q.delete(key);
		void showResults(q);
	}

	const n1 = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
	const hourText = (time: string) => time.replace(/^0(\d)/, '$1');
	const loads = Object.entries(PLUG_LOADS) as [PlugLoad, (typeof PLUG_LOADS)[PlugLoad]][];
	/** In Enchufes, that plug's «Añadir horario» with it filled in. */
	const scheduleLink = (id: string, p: { days: number[]; start: string; end: string }) =>
		`/enchufes?${new URLSearchParams({ horario: id, dias: p.days.join(','), de: p.start, a: p.end })}`;
	/** What moving it saves a year with each tariff that it changes: «−32 € con Tu tarifa». */
	const savings = (saving: (number | null)[]) =>
		data.offers
			.map((o, i) => ({ name: o.name, cents: saving[i] ?? null, flat: o.energy.kind === 'fijo' }))
			.filter((x) => x.cents !== null);

	/** What is moved, as said: «el termo, la lavadora y el 20 % del resto». */
	const movedText = $derived.by(() => {
		const names = data.plugs.filter((p) => data.moved.includes(p.id)).map((p) => p.name);
		if (data.shift)
			names.push(`el ${data.shift} % ${names.length ? 'del resto de ' : 'de '}la punta`);
		return names.length < 2
			? (names[0] ?? '')
			: `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
	});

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
	<h1 class="mb-1 text-2xl font-bold">
		¿Y si…?<GuideLink page="energia#simulación" label="la simulación" />
	</h1>
	<p class="mb-6 text-sm text-zinc-400">
		Cuánto habrías pagado de luz con otra tarifa, con lo que dicen tus <a
			href="/gastos"
			class="text-amber-400 hover:underline">facturas</a
		>: lo consumido (en punta, llano y valle) y la potencia contratada, con el contador, el bono
		social y los impuestos. Pon los precios de una oferta sin impuestos, como vienen en las
		comparativas, o haz una foto o una captura de la oferta y la IA los rellena.
	</p>

	{#if data.current || data.waiting}
		<!-- Opened bare, the page brings back the last one of this device (#669): this starts anew. -->
		<p class="mb-4">
			<a href="?nueva" class="text-sm text-amber-400 hover:underline">+ Nueva simulación, vacía</a>
		</p>
	{/if}

	{#if data.saved.length}
		<section class="mb-6">
			<h2 class="mb-2 text-sm text-zinc-400">Guardadas</h2>
			<ul class="flex flex-wrap gap-2">
				{#each data.saved as s (s.id)}
					<li
						class={[
							'flex items-center rounded-full border text-sm',
							s.id === data.opened?.id ? 'border-amber-500 bg-amber-500/10' : 'border-zinc-700'
						]}
					>
						{#if forgetting === s.id}
							<form
								method="post"
								action="?/forget"
								use:enhance={() =>
									async ({ update }) => {
										forgetting = null;
										await update({ reset: false });
									}}
								class="flex items-center gap-1 py-1 pr-1 pl-3"
							>
								<input type="hidden" name="id" value={s.id} />
								¿Borrar «{s.name}»?
								<button class="rounded-full bg-red-700 px-2 text-claro hover:bg-red-600">Sí</button>
								<button
									type="button"
									class="px-2 text-zinc-400 hover:text-white"
									onclick={() => (forgetting = null)}>No</button
								>
							</form>
						{:else}
							<a href="?{s.query}&guardada={s.id}" class="py-1 pr-1 pl-3 hover:text-white"
								>{s.name}</a
							>
							<button
								type="button"
								class="px-2 py-1 text-zinc-500 hover:text-white"
								aria-label="Borrar «{s.name}»"
								onclick={() => (forgetting = s.id)}>✕</button
							>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}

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

		<form
			method="get"
			onsubmit={calculate}
			bind:this={offersForm}
			class="mb-8 grid gap-4 sm:grid-cols-2"
		>
			{#if data.opened}
				<!-- Which kept one is being changed: its name, to save over it. -->
				<input type="hidden" name="guardada" value={data.opened.id} />
			{/if}
			{#each Object.entries(asked).filter(([k]) => k.startsWith(WAITING)) as [k, v] (k)}
				<input type="hidden" name={k} value={v} />
			{/each}
			{#if data.waiting}
				<div
					class="flex flex-wrap items-center gap-3 rounded-md border border-amber-800 bg-amber-950/30 p-3 text-sm text-amber-200 sm:col-span-2"
				>
					<p class="flex-1">
						Ya hay 4 ofertas: quita una (✕) para añadir «{data.waiting}», que entrará en su lugar.
					</p>
					<button type="button" class={secondary} onclick={dropWaiting}>Descartarla</button>
				</div>
			{/if}
			{#each shown as prefix (prefix)}
				<fieldset class="space-y-2 rounded-lg border border-zinc-800 p-4 text-sm">
					<legend class="flex items-center gap-1 px-1 font-semibold"
						>{slotName(prefix)}
						{#if shown.length > 1 || (data.slots as string[]).includes(prefix)}
							<button
								type="button"
								class="px-1 font-normal text-zinc-500 hover:text-white"
								aria-label="Quitar la {slotName(prefix).toLowerCase()}"
								onclick={() => removeSlot(prefix)}>✕</button
							>
						{/if}
					</legend>
					{#if aiReady(page.data.ai)}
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
			{#if shown.length < SLOTS.length}
				<div class="sm:col-span-2">
					<button type="button" class={secondary} onclick={addSlot}>+ Añadir oferta</button>
					<span class="ml-2 text-xs text-zinc-500">Hasta {SLOTS.length} para comparar.</span>
				</div>
			{/if}
			{#if data.plugs.length}
				<fieldset class="space-y-3 rounded-lg border border-zinc-800 p-4 text-sm sm:col-span-2">
					<legend class="px-1 font-semibold">Tus aparatos</legend>
					<p class="text-xs text-zinc-500">
						Lo que ha gastado cada enchufe, hora a hora, en el último año (cada mes con su media).
						Marca los que pasarías al valle: de 0 a 8 entre semana y todo el fin de semana.
					</p>
					<ul class="space-y-3">
						{#each data.plugs as p (p.id)}
							{@const l = p.learned}
							<li class="rounded-md bg-zinc-900 p-3">
								<div class="flex flex-col gap-2 sm:flex-row sm:items-center">
									<label class="flex min-w-0 flex-1 items-center gap-2 font-medium">
										<input
											type="checkbox"
											name="aparato"
											value={p.id}
											checked={data.moved.includes(p.id)}
											disabled={!p.canMove}
											class="rounded"
										/>
										<span aria-hidden="true">{PLUG_KINDS[p.kind].icon}</span>
										<span class="truncate">{p.name}</span>
									</label>
									<select
										form="carga-{p.id}"
										name="load"
										aria-label="Cómo se puede mover {p.name}"
										title={PLUG_LOADS[p.load].about}
										class="{select} w-full py-1 text-sm sm:w-auto"
										onchange={(e) => e.currentTarget.form?.requestSubmit()}
									>
										<option value="" selected={p.chosen === null}
											>{PLUG_LOADS[defaultLoad(p.kind)].label} (por ser {PLUG_KINDS[
												p.kind
											].label.toLowerCase()})</option
										>
										{#each loads as [value, info] (value)}
											<option {value} selected={p.chosen === value}>{info.label}</option>
										{/each}
									</select>
								</div>
								<div class="mt-1 space-y-1 text-xs text-zinc-400">
									{#if !l}
										<p>Sin consumo todavía.</p>
									{:else if p.learning}
										<p>Aprendiendo: {l.days} de {LEARN_DAYS} días.</p>
									{:else}
										<p>
											Unos {n1(p.yearKwh)} kWh al año; el {Math.round(p.inValley * 100)} % ya en valle.{#if p.load === 'ciclo' && l.cycles}{' '}
												{n1(l.cycles.perWeek)} ciclos por semana de {n1(l.cycles.kwh)} kWh y unas
												{n1(l.cycles.hours)} h, casi siempre a las {l.cycles.usualStart}:00.{/if}
										</p>
										{#if p.load === 'fijo'}
											<p>Fijo: se queda como está.</p>
										{:else if !p.canMove}
											<p>
												{p.load === 'ciclo'
													? 'Su ciclo dura más que una noche de valle: no cabe.'
													: 'No se sabe su potencia: hace falta alguna hora encendido.'}
											</p>
										{:else}
											{#if p.load === 'repartible' && movable(l, p.load) < 1}
												<p class="text-amber-400">
													No cabe entero en las 8 horas de valle: se mueve el {Math.round(
														movable(l, p.load) * 100
													)} %.
												</p>
											{/if}
											{#if p.saving}
												<p>
													Al valle:
													{#each savings(p.saving) as x, i (x.name)}{i ? ' · ' : ''}{#if x.flat}con {x.name},
															nada (precio fijo){:else}<span class="text-green-400"
																>−{euros(x.cents!)}</span
															>
															al año con {x.name}{/if}{/each}.
												</p>
											{/if}
											{#if p.proposal?.kind === 'horario'}
												{@const pr = p.proposal}
												<p class="text-zinc-300">
													Horario propuesto: todos los días, de {hourText(pr.start)} a {hourText(
														pr.end
													)} ({pr.hours} h a {n1(l.maxKw!)} kW, con margen para el mes que más gasta).
													{#if !p.locked}<a
															href={scheduleLink(p.id, pr)}
															class="text-amber-400 hover:underline">Ponerlo en Enchufes</a
														>{/if}
												</p>
												{#if p.schedules.length}
													<p>Ahora tiene: {p.schedules.join('; ')}. Quita los que sobren allí.</p>
												{/if}
											{:else if p.proposal?.kind === 'ciclo'}
												<p class="text-zinc-300">
													Con su inicio diferido, que empiece a partir de las 0:00 entre semana: un
													ciclo de unas {p.proposal.hours} h acaba antes de las 8. El fin de semana, a
													cualquier hora. Mejor sin horario en el enchufe: cortarlo lo para a medias.
												</p>
											{/if}
										{/if}
									{/if}
								</div>
							</li>
						{/each}
					</ul>
				</fieldset>
			{/if}
			<fieldset class="space-y-2 rounded-lg border border-zinc-800 p-4 text-sm sm:col-span-2">
				<legend class="px-1 font-semibold"
					>{data.plugs.length ? 'El resto de la casa, al valle' : 'Mover consumo al valle'}</legend
				>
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
					{data.plugs.length
						? 'Lo que no va por esos enchufes (el horno, el lavavajillas, la plancha…): qué parte de lo que queda en punta pasarías al valle.'
						: 'Qué parte de lo que gastas en punta pasarías al valle.'}
				</p>
				<details class="text-xs text-zinc-400">
					<summary class="cursor-pointer text-amber-400">¿Qué es esto?</summary>
					<div class="mt-2 space-y-2">
						<p>
							La punta es de 10 a 14 y de 18 a 22 entre semana; el valle, de noche (de 0 a 8) y los
							fines de semana. Con un 30 %, cada factura se recalcula, con todas las tarifas, como
							si el 30 % de sus kWh de punta se hubieran gastado en valle. El llano se queda igual.
						</p>
						<p>
							Es un «¿y si cambiara mis costumbres?»: el 0 % es tu consumo tal cual, y subiéndolo
							ves si merece la pena el esfuerzo y si cambia qué tarifa gana.
						</p>
						{#if data.plugs.length}
							<p>
								Los aparatos que marques arriba ya se mueven solos, con lo que gastaron de verdad.
								La barra es para el resto de la casa, sobre la punta que queda después.
							</p>
						{/if}
						<p>
							Solo cambia las tarifas por periodos: con un precio fijo, el kWh cuesta lo mismo a
							cualquier hora.
						</p>
					</div>
				</details>
			</fieldset>
			<div class="flex flex-wrap items-center gap-3 sm:col-span-2">
				<button class={primary}>Calcular</button>
				{#if readProblem}<span class="text-sm text-red-400">{readProblem}</span>{/if}
			</div>
		</form>
		<!-- Each plug's «cómo se mueve», saved apart: its select is in the form above by `form`. -->
		{#each data.plugs as p (p.id)}
			<form id="carga-{p.id}" method="post" action="?/load" use:enhance class="hidden">
				<input type="hidden" name="id" value={p.id} />
			</form>
		{/each}

		{#if data.offers.length}
			<section class="mb-8 scroll-mt-[calc(var(--header-h,0px)+1rem)]" id="resultados">
				{#each data.incomplete as o (o.name)}
					<p
						class="mb-3 rounded-md border border-amber-800 bg-amber-950/30 p-3 text-sm text-amber-200"
					>
						«{o.name}» no se ha calculado: {o.why}. Complétala arriba y vuelve a calcular.
					</p>
				{/each}
				{#if data.offers.length === 1 && own && !data.incomplete.length}
					<p class="mb-3 rounded-md border border-zinc-700 bg-zinc-900 p-3 text-sm text-zinc-300">
						{#if own.energy.kind === 'fijo' && (data.moved.length || data.shift)}
							Con tu tarifa de precio fijo, pasar consumo al valle no cambia nada: el kWh cuesta lo
							mismo a cualquier hora. Pon arriba una oferta por periodos en A o B (o haz una foto de
							una) para ver cuánto ahorrarías moviéndolo.
						{:else}
							Solo se calcula tu tarifa: pon arriba una oferta en A o B (o haz una foto de una) para
							compararla.
						{/if}
					</p>
				{/if}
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
						Con tu tarifa, lo movido al valle ({movedText}) te ahorra
						<span class="text-green-400">{euros(saved)}</span> al año.
					</p>
				{:else if movedText}
					<p class="mt-3 text-sm text-zinc-400">
						Con lo movido al valle ({movedText}), en las tarifas por periodos.
					</p>
				{/if}
			</section>

			{#if data.current}
				<form
					method="post"
					action="?/save"
					use:enhance={() => {
						saving = true;
						return async ({ update }) => {
							saving = false;
							// The name stays: saving again writes over it.
							await update({ reset: false });
						};
					}}
					class="mb-8 flex flex-wrap items-end gap-2 rounded-lg border border-zinc-800 p-3"
				>
					<input type="hidden" name="query" value={data.current} />
					<label class="flex min-w-48 flex-1 flex-col gap-1 text-xs text-zinc-400"
						>Guardar esta simulación, lo calculado ahora, para abrirla otro día
						<input
							name="nombre"
							required
							maxlength="60"
							value={data.opened?.name ?? ''}
							placeholder="Octopus con el termo de noche"
							class={input}
						/></label
					>
					<button class={secondary} disabled={saving}>Guardar</button>
					{#if form && 'saveProblem' in form}
						<p class="w-full text-sm text-red-400">{form.saveProblem}</p>
					{:else if form && 'savedId' in form}
						<p class="w-full text-sm text-green-400" role="status">
							{form.replaced
								? 'Guardada encima de la que tenía ese nombre.'
								: 'Guardada: está arriba, en «Guardadas».'} Al abrirla se calcula con las facturas de
							ese día.
						</p>
					{:else if data.opened}
						<p class="w-full text-xs text-zinc-500">
							Con el mismo nombre, se guarda encima de «{data.opened.name}»; con otro, una nueva.
						</p>
					{/if}
				</form>
			{/if}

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
