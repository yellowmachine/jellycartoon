<script lang="ts">
	import { enhance } from '$app/forms';
	import { fold } from 'comun/music.ts';
	import { select, secondary } from './styles.ts';

	/** One set of the screensaver (#706), or a new one: its name, series and films. */
	let {
		set,
		series,
		movies,
		tab
	}: {
		set: { id: number; name: string; seriesIds: number[]; movieIds: number[] } | null;
		series: { id: number; title: string }[];
		movies: { id: number; title: string }[];
		tab: string;
	} = $props();

	// Its own copy, edited here until it is saved.
	// svelte-ignore state_referenced_locally
	let chosenSeries = $state<number[]>([...(set?.seriesIds ?? [])]);
	// svelte-ignore state_referenced_locally
	let chosenMovies = $state<number[]>([...(set?.movieIds ?? [])]);
	let filter = $state('');
	let deleting = $state(false);

	const matches = (title: string) => !filter.trim() || fold(title).includes(fold(filter.trim()));
	/** Those that match the filter, and the chosen always: their checkboxes are what is sent. */
	function shown<T extends { id: number; title: string }>(list: T[], chosen: number[]) {
		return list.filter((i) => chosen.includes(i.id) || matches(i.title));
	}

	function toggle(list: number[], id: number) {
		const i = list.indexOf(id);
		if (i >= 0) list.splice(i, 1);
		else list.push(id);
	}
</script>

{#snippet picker(
	title: string,
	name: string,
	list: { id: number; title: string }[],
	chosen: number[]
)}
	<fieldset class="min-w-0 flex-1">
		<legend class="mb-1 text-xs text-zinc-400">{title} ({chosen.length})</legend>
		<div class="max-h-48 overflow-y-auto rounded-md border border-zinc-800 p-2 text-sm">
			{#each shown(list, chosen) as item (item.id)}
				<label class="flex items-center gap-2 py-0.5">
					<input
						type="checkbox"
						{name}
						value={item.id}
						checked={chosen.includes(item.id)}
						onchange={() => toggle(chosen, item.id)}
						class="rounded border-zinc-600 bg-zinc-950 text-amber-500"
					/>
					<span class="truncate">{item.title}</span>
				</label>
			{:else}
				<p class="text-zinc-500">Ninguna con eso.</p>
			{/each}
		</div>
	</fieldset>
{/snippet}

<form
	method="post"
	action="?seccion={tab}&/saveScreensaverSet"
	use:enhance={() =>
		async ({ update, result }) => {
			await update({ reset: !set });
			if (!set && result.type === 'success') {
				chosenSeries = [];
				chosenMovies = [];
				filter = '';
			}
		}}
	class="flex flex-col gap-3"
>
	{#if set}<input type="hidden" name="id" value={set.id} />{/if}
	<div class="flex flex-wrap gap-2">
		<input
			name="name"
			required
			maxlength="40"
			value={set?.name ?? ''}
			placeholder="Dragon Ball"
			aria-label="Nombre del set"
			class="{select} min-w-0 flex-1"
		/>
		<input
			type="search"
			bind:value={filter}
			placeholder="Buscar serie o película"
			aria-label="Buscar serie o película"
			class="{select} min-w-0 flex-1"
		/>
	</div>
	<div class="flex flex-col gap-3 sm:flex-row">
		{@render picker('Series', 'series', series, chosenSeries)}
		{@render picker('Películas', 'movie', movies, chosenMovies)}
	</div>
	<div class="flex items-center gap-3">
		<button class={secondary}>{set ? 'Guardar' : 'Crear set'}</button>
		{#if set}
			{#if deleting}
				<span class="text-sm text-red-300">¿Borrarlo?</span>
				<button
					formaction="?seccion={tab}&/deleteScreensaverSet"
					formnovalidate
					class="text-sm font-medium text-red-400 hover:underline">Sí, borrar</button
				>
				<button
					type="button"
					class="text-sm text-zinc-400 hover:text-white"
					onclick={() => (deleting = false)}>No</button
				>
			{:else}
				<button
					type="button"
					class="text-sm text-red-400 hover:underline"
					onclick={() => (deleting = true)}>Borrar</button
				>
			{/if}
		{/if}
	</div>
</form>
