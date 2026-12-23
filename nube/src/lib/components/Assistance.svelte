<!--
@component
«Asistencia» (#794): the car's insurance to call, with what they ask for, and where this device is:
the coordinates from the GPS, without network too, and the address near them if there is. In Viajes
the site's size; in the road mode, `big` and with the position its map already has.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { coordsText, whereAmI, type AssistedCar } from '#lib/cars.ts';
	import { numberText, telHref } from '#lib/sim-number.ts';
	import type { LngLat } from 'comun/road.ts';
	import { metresBetween } from 'comun/road-guide.ts';

	let {
		cars,
		at = null,
		big = false
	}: {
		/** With a number to call. */
		cars: AssistedCar[];
		/** Where we are, if the page already knows; asked to the GPS otherwise. */
		at?: LngLat | null;
		big?: boolean;
	} = $props();

	let asked = $state<{ at: LngLat; accuracy: number } | null>(null);
	let problem = $state<string | null>(null);
	let locating = $state(false);
	/** The address near `of`; not shown once away from there. */
	let near = $state<{ of: LngLat; label: string } | null>(null);
	const NEAR_METRES = 200;

	const here = $derived(at ?? asked?.at ?? null);
	const coords = $derived(here && coordsText(here));
	const today = new Date().toLocaleDateString('sv');

	async function locate() {
		locating = true;
		problem = null;
		try {
			const { lon, lat, accuracy } = await whereAmI();
			asked = { at: [lon, lat], accuracy };
			await address();
		} catch (err) {
			problem = (err as Error).message;
		} finally {
			locating = false;
		}
	}

	/** Once per opening or «Actualizar», not with each position: the family's quota. */
	async function address() {
		if (!here) return;
		const of = here;
		const res = await fetch(`/carretera/donde?lon=${of[0]}&lat=${of[1]}`).catch(() => null);
		const label = res?.ok ? ((await res.json()) as { label: string | null }).label : null;
		near = label ? { of, label } : null;
	}

	onMount(() => void (at ? address() : locate()));

	const day = (d: string) =>
		new Date(`${d}T12:00`).toLocaleDateString('es', {
			day: 'numeric',
			month: 'long',
			year: 'numeric'
		});
</script>

<div class={['flex flex-col', big ? 'gap-3' : 'gap-2']}>
	{#each cars as { id, name, insurance: i } (id)}
		<div class={big ? 'rounded-2xl bg-zinc-900 p-4' : 'rounded-md bg-zinc-900 p-3'}>
			<p class={big ? 'text-xl font-semibold' : 'font-medium'}>
				{name}{#if i.insurer}<span class="font-normal text-zinc-400">{` · ${i.insurer}`}</span>{/if}
			</p>
			{#if i.assistancePhone}
				<a
					href={telHref(i.assistancePhone)}
					class={[
						'mt-2 block rounded-xl bg-green-600 text-center font-bold text-white tabular-nums',
						big ? 'px-5 py-5 text-2xl' : 'px-4 py-3 text-lg'
					]}>Llamar al <span class="whitespace-nowrap">{numberText(i.assistancePhone)}</span></a
				>
			{/if}
			<dl class={['mt-3 flex flex-wrap gap-x-6 gap-y-1', big ? 'text-xl' : 'text-sm']}>
				{#if i.plate}
					<div>
						<dt class="inline text-zinc-400">Matrícula</dt>
						<dd class="inline">{i.plate}</dd>
					</div>
				{/if}
				{#if i.policyNumber}
					<div>
						<dt class="inline text-zinc-400">Póliza</dt>
						<dd class="inline">{i.policyNumber}</dd>
					</div>
				{/if}
				{#if i.insuredUntil}
					<div class={i.insuredUntil < today ? 'text-amber-300' : ''}>
						<dt class="inline text-zinc-400">
							{i.insuredUntil < today ? 'Venció el' : 'Vence el'}
						</dt>
						<dd class="inline">{day(i.insuredUntil)}</dd>
					</div>
				{/if}
			</dl>
		</div>
	{/each}

	<div class={big ? 'rounded-2xl bg-zinc-900 p-4' : 'rounded-md bg-zinc-900 p-3'}>
		<p class={['text-zinc-400', big ? 'text-lg' : 'text-sm']}>Estás en</p>
		{#if coords}
			{#if near && here && metresBetween(near.of, here) < NEAR_METRES}
				<p class={big ? 'text-2xl font-semibold' : 'text-lg font-medium'}>
					Cerca de {near.label}
				</p>
			{/if}
			<p class={['tabular-nums select-all', big ? 'text-2xl' : 'text-lg']}>{coords}</p>
			{#if !at && asked}
				<p class={['text-zinc-400', big ? 'text-base' : 'text-sm']}>
					Con un margen de {asked.accuracy} m
				</p>
			{/if}
		{:else if locating}
			<p class={big ? 'text-xl' : ''}>Buscando dónde estás…</p>
		{/if}
		{#if problem}
			<p class={['text-red-400', big ? 'text-lg' : 'text-sm']}>{problem}</p>
		{/if}
		<button
			class={['mt-2 text-amber-400 disabled:opacity-50', big ? 'py-2 text-lg' : 'text-sm']}
			disabled={locating}
			onclick={() => void (at ? address() : locate())}>Actualizar</button
		>
	</div>
</div>
