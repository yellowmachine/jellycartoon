<!--
@component
«Seguir aquí» (#801): what sounds in the house, a line for each, to go on with it on this device; and
once it does, that the house is paused, or on again.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { music } from 'comun/music-player.svelte.ts';
	import { placeOf } from '#lib/house-queue.ts';
	import { hereAgain } from '#lib/here-again.svelte.ts';

	onMount(() => hereAgain.watch());

	const taken = $derived(hereAgain.taken);
	const offers = $derived(music.playing || taken?.house === 'waiting' ? [] : hereAgain.offers);
	const box =
		'mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-sm';
	const action =
		'shrink-0 rounded-md border border-zinc-700 px-3 py-1.5 hover:border-amber-500/60 hover:text-white';
</script>

{#each offers as o (o.where)}
	<section class={box} aria-label="Suena en casa">
		<p class="min-w-0 flex-1 basis-48">
			<span class="text-zinc-400">{placeOf(o)} suena</span>
			<strong class="font-medium">{o.title}</strong>{#if o.artist && !o.radio}<span
					class="text-zinc-400">, de {o.artist}</span
				>{/if}
		</p>
		{#if hereAgain.canTake(o)}
			<button
				class="shrink-0 rounded-md bg-amber-500 px-3 py-1.5 font-medium text-zinc-950 hover:bg-amber-400"
				onclick={() => hereAgain.take(o)}>Seguir aquí</button
			>
		{:else}
			<span class="text-zinc-500">No está en Tu música</span>
		{/if}
	</section>
{/each}

{#if taken}
	<section class={box} role="status">
		<div class="min-w-0 flex-1 basis-48">
			<p>
				{#if taken.house === 'waiting'}
					Poniéndolo aquí…
				{:else if taken.house === 'paused'}
					Sigue aquí, y en casa se ha pausado.
				{:else if taken.house === 'on'}
					Sigue aquí y en casa.
				{:else if taken.house === 'silent'}
					No ha llegado a sonar aquí: en casa se ha dejado como estaba.
				{:else}
					En casa no ha cambiado: {taken.problem}
				{/if}
			</p>
			{#if taken.missing}
				<p class="text-zinc-400">
					{taken.missing === 1
						? '1 canción no está en Tu música: se salta.'
						: `${taken.missing} canciones no están en Tu música: se saltan.`}
				</p>
			{/if}
		</div>
		{#if taken.house === 'paused' && taken.where === 'altavoces'}
			<button class={action} onclick={() => hereAgain.house('resume', taken.where)}
				>Que siga también en casa</button
			>
		{/if}
		<button
			class="shrink-0 rounded-md px-2 py-1 text-zinc-400 hover:text-white"
			aria-label="Cerrar"
			title="Cerrar"
			onclick={() => hereAgain.close()}>✕</button
		>
	</section>
{/if}
