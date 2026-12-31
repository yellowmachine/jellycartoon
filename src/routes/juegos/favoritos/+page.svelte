<script lang="ts">
	import { onDestroy } from 'svelte';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import GameClip from 'comun/components/games/GameClip.svelte';
	import { ClipFocus } from 'comun/clip-focus.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const clips = new ClipFocus();
	onDestroy(() => clips.leave());
	const pathOf = (g: { system: string; file: string }) =>
		`${encodeURIComponent(g.system)}/${encodeURIComponent(g.file)}`;
</script>

<svelte:head>
	<title>Favoritos · Juegos · JellyCartoon</title>
</svelte:head>

<a href="/juegos" class="text-sm text-zinc-400 hover:text-white">← Juegos</a>
<h1 class="mt-2 mb-6 text-2xl font-bold">Favoritos</h1>

{#if !data.games.length}
	<p class="text-zinc-400">No tienes favoritos: se marcan en la página de cada juego.</p>
{/if}

<div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
	{#each data.games as g (pathOf(g))}
		<a href="/juegos/{pathOf(g)}" class="group block" {...clips.on(pathOf(g))}>
			<div class="relative aspect-square overflow-hidden rounded-lg bg-zinc-800">
				{#if g.cover}
					<img src={g.cover} alt="" loading="lazy" class="h-full w-full object-contain" />
				{:else}
					<span class="flex h-full items-center justify-center text-zinc-600"
						><SectionIcon name="juegos" class="h-1/3 w-1/3" /></span
					>
				{/if}
				{#if clips.shown === pathOf(g)}<GameClip src="/api/juegos/video/{pathOf(g)}" />{/if}
			</div>
			<p class="mt-1 truncate text-sm group-hover:text-lime-300">{g.title}</p>
			<p class="truncate text-xs text-zinc-400">{g.console}</p>
		</a>
	{/each}
</div>
