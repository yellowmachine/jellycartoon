<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import TvHeader from '#lib/components/TvHeader.svelte';
	import TvPoster from '#lib/components/TvPoster.svelte';
	import { chosenTag, filterTags, tagUrl, withTag } from '#lib/series-tags.ts';
	import { thumbUrl } from 'comun/thumb.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const tags = $derived(filterTags(data.series));
	const tag = $derived(chosenTag(page.url, tags));
	const shown = $derived(withTag(data.series, tag));

	/**
	 * Its series, with the focus on the first one (the TV layout's, after each navigation). In place
	 * of the last one: the remote's Back leaves the section.
	 */
	const choose = (name: string | null) => void goto(tagUrl(page.url, name), { replace: true });
</script>

<svelte:head>
	<title>Series · JellyCartoon</title>
</svelte:head>

<TvHeader title="Series" />

{#if !data.series.length}
	<p class="text-zinc-400">No hay series listas todavía.</p>
{/if}

{#if tags.length}
	<div class="mb-8 flex flex-wrap gap-3" role="group" aria-label="Por etiqueta">
		{#each [null, ...tags.map((t) => t.name)] as name (name)}
			<button
				class={[
					'rounded-full px-5 py-2 text-xl font-semibold transition duration-200 first-letter:uppercase focus-visible:scale-110',
					name === tag ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-800 text-zinc-200'
				]}
				aria-pressed={name === tag}
				onclick={() => choose(name)}>{name ?? 'Todas'}</button
			>
		{/each}
	</div>
{/if}

<div class="grid grid-cols-4 gap-8">
	{#each shown as s, i (s.id)}
		<a href="/tv/series/{s.id}" class="tv-card" data-focus={i === 0 ? '' : undefined}>
			<TvPoster
				src={s.cover ? thumbUrl(s.cover) : null}
				heading={s.title}
				detail="{s.ready} capítulos"
			/>
		</a>
	{/each}
</div>
