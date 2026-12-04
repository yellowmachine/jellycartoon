<script lang="ts">
	import TvHeader from '#lib/components/TvHeader.svelte';
	import TvPoster from '#lib/components/TvPoster.svelte';
	import { formatDuration } from 'comun/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Cine · JellyCartoon</title>
</svelte:head>

<TvHeader title="Cine" />

{#if !data.films.length}
	<p class="text-zinc-400">No hay películas listas todavía.</p>
{/if}

<div class="grid grid-cols-4 gap-8">
	{#each data.films as film (film.id)}
		<!-- Its card first: what it is, and from where to watch it. -->
		<a href="/tv/cine/{film.id}" class="tv-card">
			<TvPoster
				src="/api/movie-thumb/{film.id}"
				heading={film.title}
				detail={[film.year, formatDuration(film.durationSec)].filter(Boolean).join(' · ')}
				badge={film.completed ? 'Vista' : null}
				progress={film.positionSec ? film.positionSec / (film.durationSec || 1) : null}
			/>
		</a>
	{/each}
</div>
