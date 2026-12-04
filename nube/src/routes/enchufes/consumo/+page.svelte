<script lang="ts">
	import GuideLink from '#lib/components/GuideLink.svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { primary, secondary, field } from '#lib/styles.ts';
	import { energyText, euroText } from '#lib/plugs.ts';
	import { kwhPriceText } from '#lib/kwh-price.ts';
	import { STATS_VIEWS, VIEW_LABELS, type StatsView } from '#lib/plug-stats.ts';
	import EnchufesTabs from '#lib/components/EnchufesTabs.svelte';
	import Tarta from '#lib/components/Tarta.svelte';
	import type { PageProps } from './$types';

	/**
	 * Enchufes → Consumo (#396): what the plugs used by day, week, month and year, in columns; the
	 * period before to compare; each plug's part (with all of them, in each column too), and punta,
	 * llano and valle with such a tariff.
	 */
	let { data }: PageProps = $props();
	const s = $derived(data.stats);

	/** By day: the hour being corrected, and what went wrong. */
	let fixing = $state<{ key: string; plug: string } | null>(null);
	let problem = $state<string | null>(null);
	const current = $derived.by(() => {
		const b = fixing && s.buckets.find((x) => x.key === fixing!.key);
		const hour = b && b.hours?.[fixing!.plug];
		const plug = s.plugs.find((p) => p.id === fixing?.plug);
		return b && hour?.over && plug ? { b, hour, plug, wh: b.parts[plug.id] ?? 0 } : null;
	});

	let picked = $state<string | null>(null);
	const top = $derived(Math.max(...s.buckets.map((b) => b.wh), 1));
	const shown = $derived(s.buckets.find((b) => b.key === picked));
	const plugTop = $derived(Math.max(...s.byPlug.map((p) => p.wh), 1));

	const PERIOD_NAMES = { P1: 'Punta', P2: 'Llano', P3: 'Valle' } as const;
	/** Dearest to cheapest: red, amber, green, from the same palette as the plugs. */
	const PERIOD_COLORS = { P1: '#e66767', P2: '#c98500', P3: '#199e70' } as const;

	/** The slice lit in each ring, with its row beside: a series' id, or P1–P3. */
	let litPlug = $state<string | null>(null);
	let litPeriod = $state<string | null>(null);
	/** The middle of a ring: the whole, kWh above and euros below. */
	const whole = $derived(
		s.total.euros === null
			? energyText(s.total.wh)
			: `${energyText(s.total.wh)}\n${euroText(s.total.euros)}`
	);

	/**
	 * With all of them, each column in coloured parts, one per plug. A plug keeps its colour (by
	 * when it was added, not by how much it uses); past the eighth, «Otros» in grey. The palette is
	 * the dataviz skill's categorical one stepped for a dark background, checked on zinc-950.
	 */
	const COLORS = [
		'#3987e5',
		'#d95926',
		'#199e70',
		'#c98500',
		'#d55181',
		'#008300',
		'#9085e9',
		'#e66767'
	];
	const OTHERS = { id: 'otros', name: 'Otros', color: '#71717a' };
	/** The series, most used in the period first (at the bottom of each column). */
	const series = $derived.by(() => {
		if (s.plugId || s.byPlug.length < 2) return [];
		const list: { id: string; name: string; color: string; ids: string[]; wh: number }[] = [];
		let others: (typeof list)[number] | null = null;
		for (const p of s.byPlug) {
			const slot = s.plugs.findIndex((x) => x.id === p.id);
			if (slot >= 0 && slot < COLORS.length) {
				list.push({ id: p.id, name: p.name, color: COLORS[slot]!, ids: [p.id], wh: p.wh });
			} else {
				others ??= { ...OTHERS, ids: [], wh: 0 };
				others.ids.push(p.id);
				others.wh += p.wh;
			}
		}
		if (others) list.push(others);
		return list;
	});
	const whOf = (b: (typeof s.buckets)[number], ids: string[]) =>
		ids.reduce((sum, id) => sum + (b.parts[id] ?? 0), 0);
	const seriesOf = (id: string) => series.find((x) => x.ids.includes(id));
	const colorOf = (id: string) => seriesOf(id)?.color;
	/** The column's parts, bottom up, only those with something. */
	const partsOf = (b: (typeof s.buckets)[number]) =>
		series.map((x) => ({ ...x, wh: whOf(b, x.ids) })).filter((x) => x.wh > 0);
	/** «Termo 1,9 kWh · Nevera 400 Wh», most first. */
	const breakdown = (b: (typeof s.buckets)[number]) =>
		partsOf(b)
			.sort((x, y) => y.wh - x.wh)
			.map((x) => `${x.name} ${energyText(x.wh)}`)
			.join(' · ');

	/** The address of this page with something changed. */
	function link(change: { ver?: StatsView; dia?: string | null; enchufe?: string | null }) {
		const q = new URLSearchParams();
		const ver = change.ver ?? s.view;
		const dia = change.dia === undefined ? s.day : change.dia;
		const enchufe = change.enchufe === undefined ? s.plugId : change.enchufe;
		if (ver !== 'semana') q.set('ver', ver);
		if (dia && dia !== s.today) q.set('dia', dia);
		if (enchufe) q.set('enchufe', enchufe);
		const query = q.toString();
		return `/enchufes/consumo${query ? `?${query}` : ''}`;
	}

	const both = (wh: number, euros: number | null) =>
		`${energyText(wh)}${euros === null ? '' : ` · ${euroText(euros)}`}`;

	/** «12 % más», «30 % menos», «igual»; null with nothing before. */
	const change = $derived.by(() => {
		if (!s.before.wh) return null;
		const pct = Math.round(((s.total.wh - s.before.wh) / s.before.wh) * 100);
		if (Math.abs(pct) < 3) return 'casi igual que';
		return pct > 0 ? `un ${pct} % más que` : `un ${-pct} % menos que`;
	});
	const beforeName = $derived(
		{
			dia: 'el día anterior',
			semana: 'la semana anterior',
			mes: 'el mes anterior',
			año: 'el año anterior'
		}[s.view]
	);

	const tab = 'rounded-md px-3 py-1.5 text-sm';
</script>

<svelte:head>
	<title>Consumo · Energía · Seilide</title>
</svelte:head>

<h1 class="mb-3 text-2xl font-bold">
	Energía<GuideLink page="energia#consumo" label="el consumo" />
</h1>
<EnchufesTabs current="consumo" />

<!-- The hour being corrected, under its row. -->
{#snippet fixForm(fixed: NonNullable<typeof current>)}
	<form
		method="post"
		action="{page.url.search ? `${page.url.search}&` : '?'}/fix"
		{@attach (el) => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}
		class="sticky left-0 my-2 flex w-[calc(100vw-2rem)] flex-col gap-2 rounded-md border border-amber-500/60 bg-zinc-900 p-3 text-zinc-200 {series.length
			? 'max-w-xl'
			: 'max-w-sm'}"
		use:enhance={() =>
			async ({ result, update }) => {
				problem =
					result.type === 'failure' ? String(result.data?.message ?? 'No se pudo guardar') : null;
				await update({ reset: false });
				if (result.type === 'success') fixing = null;
			}}
	>
		<input type="hidden" name="plug" value={fixed.plug.id} />
		<input type="hidden" name="hour" value={fixed.hour.hour} />
		<p>
			{fixed.plug.name}, de {fixed.b.label}: {fixed.hour.mark === 'sin_dato'
				? 'sin dato'
				: energyText(fixed.wh)}{#if fixed.hour.raw !== null}{' '}<span class="text-zinc-400"
					>(llegó {energyText(fixed.hour.raw)})</span
				>{/if}
		</p>
		<div class="flex flex-wrap items-center gap-2">
			{#if fixed.hour.mark !== 'sin_dato'}
				<button name="to" value="sin_dato" class={secondary} formnovalidate
					>Está mal: sin dato</button
				>
			{/if}
			{#if fixed.hour.raw !== null}
				<button name="to" value="original" class={secondary} formnovalidate>Como llegó</button>
			{/if}
			<label class="flex items-center gap-2">
				<input
					name="wh"
					inputmode="decimal"
					maxlength="8"
					placeholder="850"
					aria-label="Consumo de esa hora, en Wh"
					class="{field} w-24! py-1 text-sm"
				/> Wh
			</label>
			<button name="to" value="valor" class={primary}>Poner este</button>
			<button type="button" class={secondary} onclick={() => (fixing = null)}>Cerrar</button>
		</div>
		{#if problem}<p class="text-red-400" role="alert">{problem}</p>{/if}
	</form>
{/snippet}

<!-- By day, an hour of a plug that is over: to be corrected. -->
{#snippet hourCell(b: (typeof s.buckets)[number], plug: string, text: string)}
	{@const hour = b.hours?.[plug]}
	{#if hour?.over}
		<button
			type="button"
			class="hover:underline {fixing?.key === b.key && fixing.plug === plug
				? 'font-semibold underline '
				: ''}{hour.mark === 'sin_dato'
				? 'text-amber-400'
				: hour.mark === 'corregido'
					? 'text-sky-300'
					: ''}"
			title={hour.mark === 'corregido' ? 'Corregido a mano' : undefined}
			onclick={() => {
				problem = null;
				fixing = { key: b.key, plug };
			}}>{hour.mark === 'sin_dato' ? 'sin dato' : text}</button
		>
	{:else}{text}{/if}
{/snippet}

{#if !s.plugs.length}
	<p class="text-zinc-400">Todavía no hay enchufes: añade uno en Enchufes.</p>
{:else}
	<nav class="mb-3 flex flex-wrap gap-1" aria-label="Qué enchufe">
		<a
			href={link({ enchufe: null })}
			class="{tab} {s.plugId ? 'bg-zinc-800 hover:bg-zinc-700' : 'bg-amber-600 text-zinc-950'}"
			aria-current={s.plugId ? undefined : 'page'}>Todos</a
		>
		{#each s.plugs as p (p.id)}
			<a
				href={link({ enchufe: p.id })}
				class="{tab} {s.plugId === p.id
					? 'bg-amber-600 text-zinc-950'
					: 'bg-zinc-800 hover:bg-zinc-700'}"
				aria-current={s.plugId === p.id ? 'page' : undefined}>{p.icon} {p.name}</a
			>
		{/each}
	</nav>

	<nav class="mb-4 flex flex-wrap gap-1" aria-label="Por">
		{#each STATS_VIEWS as v (v)}
			<a
				href={link({ ver: v })}
				class="{tab} {s.view === v ? 'bg-zinc-100 text-zinc-900' : 'bg-zinc-800 hover:bg-zinc-700'}"
				aria-current={s.view === v ? 'page' : undefined}>{VIEW_LABELS[v]}</a
			>
		{/each}
	</nav>

	<div class="mb-2 flex items-center justify-between gap-2">
		<a
			href={link({ dia: s.prevDay })}
			class="rounded-md px-3 py-1 hover:bg-zinc-800"
			aria-label="Anterior">‹</a
		>
		<h2 class="text-center font-semibold">{s.title}</h2>
		{#if s.nextDay}
			<a
				href={link({ dia: s.nextDay })}
				class="rounded-md px-3 py-1 hover:bg-zinc-800"
				aria-label="Siguiente">›</a
			>
		{:else}
			<span class="px-3 py-1 text-zinc-700" aria-hidden="true">›</span>
		{/if}
	</div>

	<p class="mb-4 text-center text-sm text-zinc-400">
		<span class="text-lg font-semibold text-white tabular-nums"
			>{both(s.total.wh, s.total.euros)}</span
		>
		{#if change}
			<br />{change}
			{beforeName}{s.goingOn ? ' hasta este punto' : ''} ({both(s.before.wh, s.before.euros)})
		{/if}
		{#if s.noData}
			<br /><span class="text-amber-400"
				>Sin dato en {s.noData === 1 ? 'una hora' : `${s.noData} horas`}, que no cuentan</span
			>
		{/if}
	</p>

	<section class="mb-8">
		<p
			class="mb-1 {series.length ? 'min-h-10' : 'min-h-5'} text-sm text-zinc-400"
			aria-live="polite"
		>
			{#if shown}{shown.label}: {both(shown.wh, shown.euros)}{#if series.length && shown.wh}<br
					/><span class="text-zinc-500">{breakdown(shown)}</span>{/if}{/if}
		</p>
		<div class="flex h-40 items-end gap-0.5 border-b border-zinc-700">
			{#each s.buckets as b (b.key)}
				<button
					type="button"
					class="group flex h-full min-w-0 flex-1 items-end"
					aria-label="{b.label}: {both(b.wh, b.euros)}{series.length && b.wh
						? `. ${breakdown(b)}`
						: ''}"
					onmouseenter={() => (picked = b.key)}
					onmouseleave={() => (picked = null)}
					onfocus={() => (picked = b.key)}
					onblur={() => (picked = null)}
					onclick={() => (picked = b.key)}
				>
					{#if series.length}
						<span
							class="flex w-full flex-col-reverse overflow-hidden rounded-t group-hover:brightness-125 group-focus:brightness-125"
							style:height="{(b.wh / top) * 100}%"
						>
							{#each partsOf(b) as x, i (x.id)}
								<span
									class="block w-full shrink-0 {i ? 'border-b-2 border-zinc-950' : ''}"
									style:height="{(x.wh / b.wh) * 100}%"
									style:background-color={x.color}
								></span>
							{/each}
						</span>
					{:else}
						<span
							class="block w-full rounded-t bg-amber-600 group-hover:bg-amber-500 group-focus:bg-amber-500"
							style:height="{(b.wh / top) * 100}%"
						></span>
					{/if}
				</button>
			{/each}
		</div>
		<div class="mt-1 flex gap-0.5 text-xs text-zinc-500" aria-hidden="true">
			{#each s.buckets as b (b.key)}
				<span class="relative h-4 min-w-0 flex-1">
					{#if b.tick}<span class="absolute left-0 whitespace-nowrap">{b.tick}</span>{/if}
				</span>
			{/each}
		</div>
		{#if series.length}
			<ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
				{#each series as x (x.id)}
					<li class="flex items-center gap-1.5">
						<span class="size-2.5 rounded-sm" style:background-color={x.color}></span>{x.name}
					</li>
				{/each}
			</ul>
		{/if}
		<details class="mt-2 text-sm text-zinc-400">
			<summary class="cursor-pointer">Ver como tabla</summary>
			<div class="overflow-x-auto">
				<table class="mt-2 w-full {series.length ? '' : 'max-w-sm'}">
					{#if series.length}
						<thead>
							<tr class="border-b border-zinc-700 text-xs">
								<td class="sticky left-0 bg-zinc-950"></td>
								{#each series as x (x.id)}
									<th scope="col" class="px-2 py-1 text-right font-normal whitespace-nowrap"
										>{x.name}</th
									>
								{/each}
								<th scope="col" class="py-1 pl-2 text-right font-normal">Total</th>
							</tr>
						</thead>
					{/if}
					<tbody>
						{#each s.buckets as b (b.key)}
							{@const open = current?.b.key === b.key}
							<tr
								class={[
									'border-b border-zinc-800',
									open && 'bg-amber-500/15 outline outline-amber-500/60'
								]}
							>
								<th
									scope="row"
									class={[
										// In sight with the table scrolled; opaque, the rest goes under it.
										'sticky left-0 py-1 pr-3 text-left font-normal whitespace-nowrap',
										open
											? 'bg-[color-mix(in_srgb,var(--color-amber-500)_15%,var(--color-zinc-950))]'
											: 'bg-zinc-950'
									]}>{b.label}</th
								>
								{#each series as x (x.id)}
									<td class="px-2 py-1 text-right whitespace-nowrap tabular-nums"
										>{#if x.ids.length === 1}{@render hourCell(
												b,
												x.ids[0]!,
												energyText(whOf(b, x.ids))
											)}{:else}{energyText(whOf(b, x.ids))}{/if}</td
									>
								{/each}
								<td class="py-1 pl-2 text-right whitespace-nowrap text-zinc-200 tabular-nums"
									>{#if s.plugId}{@render hourCell(b, s.plugId, both(b.wh, b.euros))}{:else}{both(
											b.wh,
											b.euros
										)}{/if}</td
								>
							</tr>
							{#if open && current}
								<tr>
									<td colspan={series.length ? series.length + 2 : 2}>
										<!-- Another one chosen: its own, and into view. -->
										{#key `${fixing?.key}-${fixing?.plug}`}{@render fixForm(current)}{/key}
									</td>
								</tr>
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
			{#if s.view === 'dia'}
				<p class="mt-2 text-xs">Toca una hora para corregirla, si está mal.</p>
			{/if}
		</details>
	</section>

	{#if s.byPlug.length > 1}
		<section class="mb-8">
			<h2 class="mb-2 font-semibold">Por enchufe</h2>
			<div class="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
				{#if series.length && s.total.wh}
					<Tarta slices={series} center={whole} label="Parte de cada enchufe" bind:lit={litPlug} />
				{/if}
				<ul class="w-full flex-1 space-y-1 text-sm">
					{#each s.byPlug as p (p.id)}
						{@const sid = seriesOf(p.id)?.id ?? null}
						<li
							class="-mx-2 rounded px-2 py-1 transition-colors {sid && litPlug === sid
								? 'bg-zinc-800'
								: ''}"
							onpointerenter={() => (litPlug = sid)}
							onpointerleave={() => (litPlug = null)}
							onfocusin={() => (litPlug = sid)}
							onfocusout={() => (litPlug = null)}
						>
							<div class="flex justify-between gap-2">
								<a href={link({ enchufe: p.id })} class="hover:underline">{p.name}</a>
								<span class="text-zinc-400 tabular-nums"
									>{both(p.wh, p.euros)} · {s.total.wh ? Math.round((p.wh / s.total.wh) * 100) : 0} %</span
								>
							</div>
							<div class="mt-1 h-2 rounded bg-zinc-800">
								<div
									class="h-2 rounded bg-amber-600"
									style:width="{(p.wh / plugTop) * 100}%"
									style:background-color={colorOf(p.id)}
								></div>
							</div>
						</li>
					{/each}
				</ul>
			</div>
		</section>
	{/if}

	{#if s.byPeriod && s.total.wh}
		<section class="mb-8">
			<h2 class="mb-2 font-semibold">Punta, llano y valle</h2>
			<div class="flex flex-col items-center gap-6 sm:flex-row">
				<Tarta
					slices={s.byPeriod.map((p) => ({
						id: p.name,
						name: PERIOD_NAMES[p.name],
						color: PERIOD_COLORS[p.name],
						wh: p.wh
					}))}
					center={whole}
					label="Punta, llano y valle"
					size={128}
					bind:lit={litPeriod}
				/>
				<ul class="w-full flex-1 space-y-1 text-sm">
					{#each s.byPeriod as p (p.name)}
						<li
							class="-mx-2 flex justify-between gap-2 rounded px-2 py-1 transition-colors {litPeriod ===
							p.name
								? 'bg-zinc-800'
								: ''}"
							onpointerenter={() => (litPeriod = p.name)}
							onpointerleave={() => (litPeriod = null)}
						>
							<span class="flex items-center gap-1.5"
								><span class="size-2.5 rounded-sm" style:background-color={PERIOD_COLORS[p.name]}
								></span>{PERIOD_NAMES[p.name]}</span
							>
							<span class="text-zinc-400 tabular-nums"
								>{both(p.wh, p.euros)} · {Math.round((p.wh / s.total.wh) * 100)} %</span
							>
						</li>
					{/each}
				</ul>
			</div>
		</section>
	{/if}

	<p class="text-xs text-zinc-500">
		{#if s.price}
			En euros, al precio de ahora: {kwhPriceText(s.price)}. Solo lo que pasa por los enchufes, no
			toda la casa.
		{:else}
			Sin precio del kWh, en euros no se sabe: sube la factura de la luz a Gastos o ponlo en
			Enchufes.
		{/if}
	</p>
{/if}
