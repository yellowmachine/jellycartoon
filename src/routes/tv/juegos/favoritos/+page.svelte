<script lang="ts">
	import { onDestroy } from 'svelte';
	import TvHeader from '#lib/components/TvHeader.svelte';
	import TvPoster from '#lib/components/TvPoster.svelte';
	import { consoleColor } from '#lib/console-colors.ts';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import GameClip from 'comun/components/games/GameClip.svelte';
	import { ClipFocus } from 'comun/clip-focus.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const clips = new ClipFocus({ mouse: false });
	onDestroy(() => clips.leave());
	const pathOf = (g: { system: string; file: string }) =>
		`${encodeURIComponent(g.system)}/${encodeURIComponent(g.file)}`;
</script>

<svelte:head>
	<title>Favoritos · JellyCartoon</title>
</svelte:head>

<TvHeader title="Favoritos" />

{#if !data.games.length}
	<p class="text-zinc-400">No tienes favoritos: se marcan en la página de cada juego.</p>
{/if}

<div class="grid grid-cols-4 gap-8" data-tv-fast>
	{#each data.games as g, i (pathOf(g))}
		<!-- Each lit in its own console's colour. -->
		<a
			href="/tv/juegos/{pathOf(g)}"
			class="group tv-card"
			style:--retro={consoleColor(g.system)}
			data-focus={i === 0 ? '' : undefined}
			{...clips.on(pathOf(g))}
		>
			<TvPoster
				src={g.cover}
				shape="square"
				fit="contain"
				heading={g.title}
				detail={g.console}
				accent="group-focus-visible:text-lime-300"
			>
				{#snippet fallback()}<SectionIcon name="juegos" class="h-1/3 w-1/3" />{/snippet}
				{#if clips.shown === pathOf(g)}<GameClip src="/api/juegos/video/{pathOf(g)}" />{/if}
			</TvPoster>
		</a>
	{/each}
</div>
