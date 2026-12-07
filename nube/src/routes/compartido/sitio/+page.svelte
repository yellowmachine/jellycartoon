<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import { primary, secondary } from '#lib/styles.ts';
	import { CHOICES, chosenFirst, LAST_CHOICE_KEY, type PlaceChoice } from '#lib/shared-place.ts';

	/**
	 * A place shared from a map (#734's follow-up): go there now (Carretera) or keep it in Viajes →
	 * Sitios. The last one chosen on this device first and marked.
	 */
	const params = $derived(page.url.searchParams);
	const name = $derived(params.get('nombre') || 'Sitio compartido');
	const address = $derived(params.get('direccion'));
	const at = $derived(params.get('destino'));
	const asked = $derived(params.get('buscar'));

	let last = $state<PlaceChoice | null>(null);
	onMount(() => {
		const kept = localStorage.getItem(LAST_CHOICE_KEY);
		last = CHOICES.includes(kept as PlaceChoice) ? (kept as PlaceChoice) : null;
	});
	const order = $derived(chosenFirst(last));
	const first = $derived(order[0]);

	const road = $derived(
		`/carretera?${new URLSearchParams(at ? { destino: at, nombre: name } : { buscar: asked ?? name })}`
	);
	const keep = $derived(
		`/viajes?${new URLSearchParams({
			sitio: 'nuevo',
			nombre: name,
			...(at ? { destino: at } : {}),
			...(address ? { direccion: address } : {}),
			...(!at && asked ? { buscar: asked } : {})
		})}#sitios`
	);
	const choose = (choice: PlaceChoice) => localStorage.setItem(LAST_CHOICE_KEY, choice);
	const card = 'rounded-lg border p-4 flex flex-col gap-3';
	const marked = (choice: PlaceChoice) =>
		first === choice ? 'border-amber-500/60 bg-amber-500/5' : 'border-zinc-800';
	const button = (choice: PlaceChoice) => (first === choice ? primary : secondary);
</script>

<svelte:head><title>Sitio compartido</title></svelte:head>

<h1 class="mb-1 text-2xl font-bold">¿Qué hago con este sitio?</h1>
<p class="mb-6 text-sm text-zinc-400">📍 {name}{address ? ` · ${address}` : ''}</p>

<div class="flex max-w-xl flex-col gap-4">
	{#each order as choice (choice)}
		{#if choice === 'carretera'}
			<div class="{card} {marked('carretera')}">
				<h2 class="flex items-center gap-2 font-semibold">
					<SectionIcon name="viajes" class="h-6 w-6" />Ir ahora
				</h2>
				<p class="text-sm text-zinc-400">
					{at
						? 'Abre el modo carretera con la ruta hasta allí.'
						: 'Abre el modo carretera con su nombre para buscarlo.'}
				</p>
				<a href={road} class="self-start {button('carretera')}" onclick={() => choose('carretera')}
					>Ir ahora</a
				>
			</div>
		{:else}
			<div class="{card} {marked('sitios')}">
				<h2 class="flex items-center gap-2 font-semibold">
					<SectionIcon name="ubicacion" class="h-6 w-6" />Guardar en Sitios
				</h2>
				<p class="text-sm text-zinc-400">
					{at
						? 'Abre Viajes → Mis sitios con el nombre y el punto puestos: solo falta «Guardar».'
						: 'Abre Viajes → Mis sitios buscándolo: elige el bueno y guárdalo.'}
				</p>
				<a href={keep} class="self-start {button('sitios')}" onclick={() => choose('sitios')}
					>Guardar en Sitios</a
				>
			</div>
		{/if}
	{/each}
</div>
