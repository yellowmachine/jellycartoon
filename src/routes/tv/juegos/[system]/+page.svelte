<script lang="ts">
	import { onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import TvHeader from '#lib/components/TvHeader.svelte';
	import TvPoster from '#lib/components/TvPoster.svelte';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import FavoriteStar from 'comun/components/games/FavoriteStar.svelte';
	import GameClip from 'comun/components/games/GameClip.svelte';
	import { ClipFocus } from 'comun/clip-focus.svelte.ts';
	import { GameBrowser } from 'comun/game-browser.svelte.ts';
	import { queryOf, withQuery } from 'comun/game-list.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const system = $derived(page.params.system!);
	const list = new GameBrowser(
		() => system,
		() => data.games,
		{ ...queryOf(page.url.searchParams), search: '' }
	);
	$effect(() => {
		void list.askCovers(
			system,
			list.shown.map((g) => g.file)
		);
	});
	const clips = new ClipFocus({ mouse: false });
	onDestroy(() => {
		clips.leave();
		list.stop();
	});

	/** Its games, with the focus on the first one (the TV layout's, after each navigation). */
	function choose(letter: string | null) {
		list.query = { letter, search: '' };
		void goto(withQuery(page.url, list.query), { replace: true });
	}
</script>

<svelte:head>
	<title>{data.name} · JellyCartoon</title>
</svelte:head>

<TvHeader title={data.name} />

<!-- With many games, their first letters; no search, as writing with the remote is slow. -->
{#if list.long}
	<div class="mb-8 flex flex-wrap gap-3" role="group" aria-label="Por la primera letra">
		{#each [null, ...list.letters] as letter (letter)}
			<button
				class={[
					'min-w-14 rounded-xl px-4 py-2 text-2xl font-semibold',
					list.query.letter === letter ? 'bg-lime-400 text-zinc-950' : 'bg-zinc-800 text-zinc-300'
				]}
				aria-pressed={list.query.letter === letter}
				aria-label={letter === '#' ? 'Números y signos' : undefined}
				onclick={() => choose(letter)}>{letter ?? 'Todos'}</button
			>
		{/each}
	</div>
{/if}

<div class="grid grid-cols-4 gap-8" data-tv-fast>
	{#each list.shown as g, i (g.file)}
		<a
			href="/tv/juegos/{encodeURIComponent(system)}/{encodeURIComponent(g.file)}"
			class="group tv-card"
			data-focus={i === 0 ? '' : undefined}
			{...clips.on(g.file)}
		>
			<!-- Its box, whole: some are wider than tall, some taller. -->
			<TvPoster
				src={list.covers[g.file] ?? null}
				shape="square"
				fit="contain"
				heading={g.detail ? `${g.title} · ${g.detail}` : g.title}
				accent="group-focus-visible:text-lime-300"
			>
				{#snippet fallback()}<SectionIcon name="juegos" class="h-1/3 w-1/3" />{/snippet}
				{#if clips.shown === g.file}
					<GameClip
						src="/api/juegos/video/{encodeURIComponent(system)}/{encodeURIComponent(g.file)}"
					/>
				{/if}
				{#if data.favorites.includes(g.file)}
					<FavoriteStar class="top-3 right-3 h-11 w-11" />
				{/if}
			</TvPoster>
		</a>
	{/each}
</div>
{#if list.shown.length < list.found.length}
	{#key list.shown.length}
		<div {@attach list.atEnd}></div>
	{/key}
{/if}
