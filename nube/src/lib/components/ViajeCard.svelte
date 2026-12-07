<script lang="ts">
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { tripWhen, type TripCard } from '#lib/trip-card.ts';

	/**
	 * A trip proposed by the AI in Preguntar: where it found it goes, from where and when, and
	 * «Crear viaje», through /preguntar's action from any page (the side panel, #504).
	 */
	let {
		card,
		message,
		index,
		ondone
	}: {
		card: TripCard;
		message: number;
		index: number;
		ondone?: (card: TripCard) => void;
	} = $props();

	let sending = $state(false);
	let problem = $state<string | null>(null);
</script>

<form
	method="post"
	action="/preguntar?/trip"
	class="mt-2 rounded-xl border border-zinc-700 bg-zinc-900/80 p-3"
	use:enhance={() => {
		sending = true;
		problem = null;
		// Not update(): from another page it would take there (Kit 3).
		return async ({ result }) => {
			sending = false;
			if (result.type === 'success' && result.data?.trip) {
				ondone?.(result.data.trip as TripCard);
				void refreshAll();
			} else
				problem =
					result.type === 'failure' ? String(result.data?.message ?? 'No se pudo') : 'No se pudo';
		};
	}}
>
	<input type="hidden" name="message" value={message} />
	<input type="hidden" name="card" value={index} />
	<p class="text-sm font-semibold text-zinc-300">🧳 Viaje</p>
	<p class="mt-1 font-medium text-zinc-100">{card.name}</p>
	<p class="mt-1 text-sm text-zinc-300">
		{card.from.name} → <span class="font-medium">{card.to.name}</span>
	</p>
	{#if card.to.address}<p class="text-xs break-words text-zinc-500">{card.to.address}</p>{/if}
	<p class="mt-1 text-sm text-zinc-300">Ida {tripWhen(card.day, card.time)}</p>
	{#if card.back}
		<p class="text-sm text-zinc-300">Vuelta {tripWhen(card.back.day, card.back.time)}</p>
	{/if}
	{#if !card.tripId}
		<p class="mt-1 text-xs text-zinc-500">
			Se calcula el camino en coche y sale en la Agenda. Si el sitio no es ese, dímelo.
		</p>
		<button
			class="mt-3 rounded-md bg-amber-500 px-4 py-1.5 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
			disabled={sending}>{sending ? 'Calculando la ruta…' : 'Crear viaje'}</button
		>
	{:else}
		<p class="mt-2 text-sm text-emerald-400">✓ Creado en Viajes</p>
		<a href="/viajes" class="mt-1 inline-block text-sm text-zinc-400 hover:underline"
			>Ver en Viajes</a
		>
	{/if}
	{#if problem}<p class="mt-2 text-sm text-red-400">{problem}</p>{/if}
</form>
