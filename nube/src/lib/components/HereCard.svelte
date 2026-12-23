<!--
@component
Where this device is, to tell whoever comes to help (#794): the coordinates from the GPS, without
network too, and the address near them if there is. In «Asistencia» and in Emergencias.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { coordsText, whereAmI } from '#lib/cars.ts';
	import type { LngLat } from 'comun/road.ts';
	import { metresBetween } from 'comun/road-guide.ts';

	let {
		at = null,
		big = false,
		auto = true
	}: {
		/** Where we are, if the page already knows; asked to the GPS otherwise. */
		at?: LngLat | null;
		big?: boolean;
		/** Asked on opening; false, only when touched (a page opened for something else). */
		auto?: boolean;
	} = $props();

	let asked = $state<{ at: LngLat; accuracy: number } | null>(null);
	let problem = $state<string | null>(null);
	let locating = $state(false);
	/** The address near `of`; not shown once away from there. */
	let near = $state<{ of: LngLat; label: string } | null>(null);
	const NEAR_METRES = 200;

	const here = $derived(at ?? asked?.at ?? null);
	const coords = $derived(here && coordsText(here));

	async function locate() {
		locating = true;
		problem = null;
		try {
			const { lon, lat, accuracy } = await whereAmI();
			asked = { at: [lon, lat], accuracy };
		} catch (err) {
			problem = (err as Error).message;
		} finally {
			locating = false;
		}
		await address();
	}

	/** Once per opening or «Actualizar», not with each position: the family's quota. */
	async function address() {
		if (!here) return;
		const of = here;
		const res = await fetch(`/carretera/donde?lon=${of[0]}&lat=${of[1]}`).catch(() => null);
		const label = res?.ok ? ((await res.json()) as { label: string | null }).label : null;
		near = label ? { of, label } : null;
	}

	onMount(() => {
		if (at) void address();
		else if (auto) void locate();
	});
</script>

<div class={big ? 'rounded-2xl bg-zinc-900 p-4' : 'rounded-md bg-zinc-900 p-3'}>
	<p class={['text-zinc-400', big ? 'text-lg' : 'text-sm']}>
		{coords || locating ? 'Estás en' : 'Lo primero que te preguntarán es dónde estás.'}
	</p>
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
		onclick={() => void (at ? address() : locate())}
		>{coords || problem || locating ? 'Actualizar' : 'Ver dónde estoy'}</button
	>
</div>
