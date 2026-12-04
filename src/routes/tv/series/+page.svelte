<script lang="ts">
	import TvHeader from '#lib/components/TvHeader.svelte';
	import TvPoster from '#lib/components/TvPoster.svelte';
	import { thumbUrl } from 'comun/thumb.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Series · JellyCartoon</title>
</svelte:head>

<TvHeader title="Series" />

{#if !data.series.length}
	<p class="text-zinc-400">No hay series listas todavía.</p>
{/if}

<div class="grid grid-cols-4 gap-8">
	{#each data.series as s (s.id)}
		<a href="/tv/series/{s.id}" class="tv-card">
			<TvPoster
				src={s.cover ? thumbUrl(s.cover) : null}
				heading={s.title}
				detail="{s.ready} capítulos"
			/>
		</a>
	{/each}
</div>
