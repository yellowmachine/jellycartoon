<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import ConfirmForm from 'comun/components/ConfirmForm.svelte';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import GuideLink from '#lib/components/GuideLink.svelte';
	import { euros, MONTH_NAMES, monthOf } from 'comun/expenses.ts';
	import { wishesOf } from '#lib/summary.ts';
	import { field, secondary, select } from '#lib/styles.ts';
	import { seenOn } from '#lib/wishes.ts';
	import Seguimiento from '../Seguimiento.svelte';
	import DeseosTabs from '../DeseosTabs.svelte';
	import { monthPlus } from '../period.ts';
	import type { PageProps } from './$types';

	/**
	 * Comprados (#631): what the family bought of their wishes, by month (this one first), by year or
	 * found by words in any; what was spent, of the period shown.
	 */
	let { data }: PageProps = $props();

	const chosenPerson = $derived(page.url.searchParams.get('persona'));
	const nameOf = (id: string) => {
		const p = data.people.find((x) => x.id === id);
		return p ? (p.me ? 'Tú' : p.name) : '';
	};
	const list = $derived(data.all.slice(0, data.shown));
	const shownAlready = $derived(Number(page.url.searchParams.get('ya')) || null);
	$effect(() => {
		if (shownAlready)
			document.getElementById(`deseo-${shownAlready}`)?.scrollIntoView({ block: 'center' });
	});

	/** This page with what is chosen now, but for what changes; «Ver más» starts again. */
	const link = (change: {
		persona?: string | null;
		comprados?: string | null;
		buscar?: string | null;
		ver?: string | null;
	}) => {
		const chosen = {
			persona: chosenPerson,
			comprados: page.url.searchParams.get('comprados'),
			buscar: page.url.searchParams.get('buscar'),
			ver: null,
			...change
		};
		const params = new URLSearchParams();
		for (const [key, value] of Object.entries(chosen)) if (value) params.set(key, value);
		const query = `${params}`;
		return query ? `?${query}` : page.url.pathname;
	};

	const period = $derived(data.period);
	const thisMonth = $derived(data.today.slice(0, 7));
	const year = $derived(period?.slice(0, 4) ?? data.today.slice(0, 4));
	const years = $derived(
		[...new Set([data.today.slice(0, 4), ...data.months.map((m) => m.month.slice(0, 4))])].sort()
	);
	const olderYear = $derived(years.filter((y) => y < year).at(-1) ?? null);
	const newerYear = $derived(years.find((y) => y > year) ?? null);
	const yearMonths = $derived(data.months.filter((m) => m.month.startsWith(year)));
	const monthName = (month: string) => MONTH_NAMES[Number(month.slice(5, 7)) - 1]!.toLowerCase();
	const periodText = $derived(
		!period ? '' : period.length === 4 ? `en ${period}` : `en ${monthName(period)} de ${year}`
	);
	/** Month by month: the one before, and the one after up to this one. */
	const before = $derived(period?.length === 7 ? monthPlus(period, -1) : null);
	const after = $derived(period?.length === 7 && period < thisMonth ? monthPlus(period, 1) : null);
	/** Each expense in Dinero once, as the Resumen: several bought together are one. Of all the period. */
	const spent = $derived(
		data.kid
			? null
			: wishesOf(
					data.all.flatMap((w) =>
						w.bought
							? [
									{
										id: w.id,
										title: w.title,
										person: '',
										shop: w.shop,
										on: w.bought.on,
										priceCents: w.priceCents,
										shippingCents: w.shippingCents,
										extraCents: w.extraCents,
										currency: w.currency,
										expenseId: w.bought.expenseId
									}
								]
							: []
					),
					new Map(Object.entries(data.totals).map(([id, t]) => [Number(id), t]))
				)
	);
	const chip = (on: boolean) =>
		`rounded-full px-3 py-1 text-sm ${on ? 'bg-amber-500 font-medium text-zinc-950' : 'bg-zinc-800 hover:bg-zinc-700'}`;
</script>

<svelte:head>
	<title>Comprados · Deseos · Seilide</title>
</svelte:head>

<h1 class="mb-1 flex items-center gap-2 text-2xl font-bold">
	<SectionIcon name="deseos" class="h-7 w-7" />Deseos<GuideLink page="deseos" label="los deseos" />
</h1>
<DeseosTabs />

{#if data.people.length > 1}
	<nav class="mb-3 flex flex-wrap gap-2" aria-label="Persona">
		<a href={link({ persona: null })} class={chip(!chosenPerson)}>Todos</a>
		{#each data.people as p (p.id)}
			<a href={link({ persona: p.id })} class={chip(chosenPerson === p.id)}
				>{p.me ? 'Tú' : p.name}</a
			>
		{/each}
	</nav>
{/if}

<div class="flex flex-wrap items-center gap-2 text-sm">
	{#if !data.search}
		<span class="flex items-center gap-1">
			{#if olderYear}<a
					href={link({ comprados: olderYear })}
					class="rounded-md border border-zinc-700 px-2 py-1 hover:bg-zinc-800"
					aria-label="Año anterior, {olderYear}">‹</a
				>{/if}
			<span class="px-1 font-medium tabular-nums">{year}</span>
			{#if newerYear}<a
					href={link({ comprados: newerYear })}
					class="rounded-md border border-zinc-700 px-2 py-1 hover:bg-zinc-800"
					aria-label="Año siguiente, {newerYear}">›</a
				>{/if}
		</span>
		<form method="get">
			{#if chosenPerson}<input type="hidden" name="persona" value={chosenPerson} />{/if}
			<select
				name="comprados"
				aria-label="Mes"
				class={select}
				value={period}
				onchange={(e) => e.currentTarget.form?.requestSubmit()}
			>
				<option value={year}>Todo el año</option>
				{#if period?.length === 7 && !yearMonths.some((m) => m.month === period)}
					<option value={period}>{monthName(period)} (0)</option>
				{/if}
				{#each yearMonths as m (m.month)}
					<option value={m.month}>{monthName(m.month)} ({m.count})</option>
				{/each}
			</select>
		</form>
	{/if}
	<form method="get" class="flex min-w-48 flex-1 gap-2" role="search">
		{#if chosenPerson}<input type="hidden" name="persona" value={chosenPerson} />{/if}
		<input
			type="search"
			name="buscar"
			value={data.search ?? ''}
			placeholder="Buscar en todos los años…"
			aria-label="Buscar en los comprados: título o tienda"
			class="{field} min-w-0 flex-1"
		/>
		<button class={secondary}>Buscar</button>
	</form>
	{#if data.search}
		<a href={link({ buscar: null })} class="text-amber-400 hover:underline">Quitar la búsqueda</a>
	{/if}
</div>
<p class="mt-2 text-sm text-zinc-400" role="status">
	{data.all.length === 1 ? '1 comprado' : `${data.all.length} comprados`}{spent
		? ` · ${euros(spent.total)}${spent.unknown ? ` (${spent.unknown} sin precio, no cuentan)` : ''}`
		: ''}{data.search ? ` con «${data.search}»` : ` ${periodText}`}
</p>
{#if !data.all.length}
	<p class="mt-2 text-sm text-zinc-400">
		{data.search ? 'Nada comprado con esas palabras.' : `Nada comprado ${periodText}.`}
	</p>
{/if}
<ul class="mt-3 divide-y divide-zinc-800 rounded-lg border border-zinc-800">
	{#each list as w (w.id)}
		{#if w.bought}
			<li id="deseo-{w.id}" class="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
				<div class="min-w-40 flex-1">
					{#if w.url}
						<a
							href={w.url}
							target="_blank"
							rel="noopener noreferrer"
							class="line-clamp-2 hover:underline">{w.title}</a
						>
					{:else}
						<p class="line-clamp-2">{w.title}</p>
					{/if}
					<p class="text-zinc-400">
						{w.shop ? `${w.shop} · ` : ''}{nameOf(w.personId)} · {w.direct
							? 'otra compra'
							: 'comprado'}
						{seenOn(`${w.bought.on}T12:00:00`)}
						{w.bought.mine ? 'por ti' : `por ${w.bought.name}`}
					</p>
				</div>
				<Seguimiento {w} />
				{#if w.bought.expenseId && !data.kid}
					<a
						href="/gastos?mes={monthOf(w.bought.on)}&gasto={w.bought.expenseId}"
						class="text-amber-400 hover:underline">Ver el gasto</a
					>
				{/if}
				{#if w.bought.mine && !w.direct}
					<form method="post" action="?/unbuy" use:enhance>
						<input type="hidden" name="id" value={w.id} />
						<button
							class="text-zinc-400 hover:underline"
							title={w.bought.expenseId
								? 'Vuelve a la lista; el gasto sigue en Dinero'
								: 'Vuelve a la lista'}>Deshacer</button
						>
					</form>
				{/if}
				{#if w.bought.mine && w.direct}
					<!-- A purchase never wished has no list to go back to: undone, it is gone. What was
					     wished stays here, the house's memory (who gave what): only «Deshacer» above. -->
					<ConfirmForm
						action="?/delete"
						fields={{ id: w.id }}
						label="Deshacer"
						question={w.bought.expenseId
							? '¿Deshacer esta compra? Se borra; el gasto sigue en Dinero'
							: '¿Deshacer esta compra? Se borra'}
						yes="Sí, deshacer"
						class="text-zinc-400 hover:underline"
					/>
				{/if}
			</li>
		{/if}
	{/each}
</ul>
{#if data.all.length > list.length}
	<!-- In a year or a search: the rest of the period, as many again. -->
	<a
		href={link({ ver: String(data.shown + 50) })}
		data-sveltekit-noscroll
		class="mt-3 inline-block text-sm text-amber-400 hover:underline"
		>Ver más ({data.all.length - list.length} más)</a
	>
{/if}

{#if before || after}
	<!-- Month by month, at the foot. -->
	<nav class="mt-6 flex items-center justify-between text-sm" aria-label="Meses">
		{#if before}<a href={link({ comprados: before })} class="text-amber-400 hover:underline"
				>‹ {monthName(before)}{before.slice(0, 4) !== year ? ` de ${before.slice(0, 4)}` : ''}</a
			>{:else}<span></span>{/if}
		{#if after}<a href={link({ comprados: after })} class="text-amber-400 hover:underline"
				>{monthName(after)}{after.slice(0, 4) !== year ? ` de ${after.slice(0, 4)}` : ''} ›</a
			>{/if}
	</nav>
{/if}
