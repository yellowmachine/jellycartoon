<script lang="ts">
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import PizcaCode from '#lib/components/PizcaCode.svelte';
	import { effectSaid, type OrderCard } from '#lib/order-said.ts';

	/**
	 * An order asked in Preguntar (#711, Pizca's `now`): what it would do, each effect on its
	 * events, and «Hazlo todo», through /preguntar's action from any page (the side panel, #504).
	 * Nothing is done before. Done, what came of it.
	 */
	let {
		card,
		message,
		index,
		ondone
	}: {
		card: OrderCard;
		message: number;
		index: number;
		ondone?: (card: OrderCard) => void;
	} = $props();

	let sending = $state(false);
	let problem = $state<string | null>(null);
	const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
	const late = $derived(!card.done && Date.parse(card.until) < Date.now());
</script>

<form
	method="post"
	action="/preguntar?/orden"
	class="mt-2 rounded-xl border border-zinc-700 bg-zinc-900/80 p-3"
	use:enhance={() => {
		sending = true;
		problem = null;
		// Not update(): from another page it would take there (Kit 3).
		return async ({ result }) => {
			sending = false;
			if (result.type === 'success' && result.data?.orden) {
				ondone?.(result.data.orden as OrderCard);
				void refreshAll();
			} else
				problem =
					result.type === 'failure' ? String(result.data?.message ?? 'No se pudo') : 'No se pudo';
		};
	}}
>
	<input type="hidden" name="message" value={message} />
	<input type="hidden" name="card" value={index} />
	<p class="text-sm font-semibold text-zinc-300">📅 Orden</p>
	{#if card.understood}<p class="mt-1 text-zinc-200">{capital(card.understood)}</p>{/if}
	<ul class="mt-1 list-disc pl-5 text-sm text-zinc-300">
		{#each card.effects as e, i (i)}
			<li>
				{capital(effectSaid(e))}
				{#if e.targets.length > 3}
					<details class="text-xs text-zinc-400">
						<summary>Ver las {e.targets.length}</summary>
						<ul class="pl-4">
							{#each e.targets as t (t.id)}<li>{t.label}</li>{/each}
						</ul>
					</details>
				{/if}
			</li>
		{/each}
	</ul>
	{#if card.code}<PizcaCode code={card.code} />{/if}
	{#if card.done}
		<p class="mt-2 text-sm text-emerald-400">✓ {capital(card.result ?? 'Hecho')}</p>
		<a href="/agenda" class="mt-1 inline-block text-sm text-zinc-400 hover:underline"
			>Ver en Agenda</a
		>
	{:else if late}
		<p class="mt-2 text-sm text-zinc-500">Ha caducado: pídelo otra vez.</p>
	{:else}
		<button
			class="mt-3 rounded-md bg-amber-500 px-4 py-1.5 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
			disabled={sending}>{sending ? 'Un momento…' : 'Hazlo todo'}</button
		>
	{/if}
	{#if problem}<p class="mt-2 text-sm text-red-400">{problem}</p>{/if}
</form>
