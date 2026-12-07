<script lang="ts">
	import GuideLink from '#lib/components/GuideLink.svelte';
	import Cars from '#lib/components/Cars.svelte';
	import PlannedTrips from '#lib/components/PlannedTrips.svelte';
	import RouteMaps from '#lib/components/RouteMaps.svelte';
	import SavedPlaces from '#lib/components/SavedPlaces.svelte';
	import { page } from '$app/state';
	import { placeDraftOf } from '#lib/shared-place.ts';
	import SendLocation from '#lib/components/SendLocation.svelte';
	import { section } from '#lib/styles.ts';
	import ViajesTabs from '#lib/components/ViajesTabs.svelte';
	import type { PageProps } from './$types';

	/**
	 * Viajes → Próximos: the trips still to come, and the places and routes kept with their name
	 * (#151), for the road mode and the trips' legs. Those made, in Hechos.
	 */
	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Viajes · Seilide</title>
</svelte:head>

<div class="mb-1 flex flex-wrap items-center gap-3">
	<h1 class="mr-auto text-2xl font-bold">
		Viajes<GuideLink page="viajes" label="los viajes" />
	</h1>
	<a
		href="/carretera"
		class="rounded-md border border-zinc-700 px-3 py-1 text-sm hover:bg-zinc-900"
		title="Para la tablet del coche: lo que suena en grande, el micrófono y nada de vídeo"
		>Modo carretera</a
	>
</div>
<ViajesTabs current="proximos" />

<!-- Only with a car in Ajustes → Casa (#317). -->
{#if data.cars.length}
	<Cars
		cars={data.cars}
		mine={data.myCar}
		map={data.map}
		problem={form && 'car' in form ? (form.car ?? null) : null}
	/>
{/if}

<!-- «Mandar mi ubicación» (#550): now, or the trip as it goes, to the family or a linked one. -->
{#if data.sendable.length}
	<section class="{section} mt-6" id="ubicacion">
		<h2 class="mb-1 font-semibold">Mandar mi ubicación</h2>
		<SendLocation people={data.sendable} />
	</section>
{/if}

<PlannedTrips
	trips={data.planned}
	weather={data.weather}
	people={data.people}
	places={data.places}
	routes={data.routes}
	problems={form && ('trip' in form || 'leg' in form) ? form : null}
/>

<SavedPlaces
	places={data.places}
	routes={data.routes}
	map={data.map}
	problems={form ?? null}
	start={placeDraftOf(page.url.searchParams)}
/>

{#if data.routeMaps.map}
	<RouteMaps
		routes={data.routes}
		view={data.routeMaps}
		problem={form && 'maps' in form ? (form.maps ?? null) : null}
	/>
{/if}
