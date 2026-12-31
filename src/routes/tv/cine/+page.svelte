<script lang="ts">
	import TvHeader from '#lib/components/TvHeader.svelte';
	import PosterFrame from '#lib/components/PosterFrame.svelte';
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

<div class={['grid grid-cols-6 gap-8', data.letters.length && 'mr-16']}>
	{#each data.films as film (film.id)}
		<!-- Its card first: what it is, and from where to watch it. -->
		<a id="pelicula-{film.id}" href="/tv/cine/{film.id}" class="tv-card">
			<TvPoster
				src={film.poster
					? `/api/cartel/${film.id}?v=${film.poster}`
					: `/api/movie-thumb/${film.id}`}
				shape="poster"
				heading={film.title}
				detail={[film.year, formatDuration(film.durationSec)].filter(Boolean).join(' · ')}
				badge={film.completed ? 'Vista' : null}
				progress={film.positionSec ? film.positionSec / (film.durationSec || 1) : null}
			>
				{#if !film.poster}<PosterFrame title={film.title} tv />{/if}
			</TvPoster>
		</a>
	{/each}
</div>

<!--
	The letters, always at hand at the right edge: from any row, going right. After the films, so
	the page still opens with the focus on the first one.
-->
{#if data.letters.length}
	<div
		class="fixed inset-y-4 right-2 flex w-10 flex-col justify-center"
		role="group"
		aria-label="Ir a una letra"
		data-tv-fixed
	>
		{#each data.letters as { letter, id } (letter)}
			<button
				class="flex max-h-10 min-h-0 flex-1 items-center justify-center rounded-lg text-xl font-semibold text-zinc-400 focus-visible:bg-amber-400 focus-visible:text-zinc-950 focus-visible:outline-none"
				aria-label={letter === '#' ? 'Números y signos' : letter}
				onclick={() => document.getElementById(`pelicula-${id}`)?.focus()}>{letter}</button
			>
		{/each}
	</div>
{/if}
