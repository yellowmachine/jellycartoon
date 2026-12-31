<!--
@component
A console's games (#405), each with its box, which may come later. With many, a search, their first
letters, and a page more as the end is near.
-->
<script lang="ts" module>
	import type { ConsoleGame } from 'comun/games.ts';
	import type { GameQuery } from 'comun/game-list.ts';

	export interface GameListProps {
		/** The console's id, for each game's link. */
		system: string;
		/** The console's name, as the title. */
		name: string;
		/** Its games. */
		games: ConsoleGame[];
		/** The letter or search it opens with, from the page's address. */
		query: GameQuery;
		/** Where a game's video is asked for (#817), by its file; without it, no videos (Seilide). */
		clip?: (file: string) => string;
		/** The files of the person's favourites, with a star; only in the house. */
		favorites?: string[];
		/** Another letter or search, for the page's address. */
		onquery: (query: GameQuery) => void;
	}
</script>

<script lang="ts">
	import { onDestroy } from 'svelte';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import FavoriteStar from 'comun/components/games/FavoriteStar.svelte';
	import GameClip from 'comun/components/games/GameClip.svelte';
	import { ClipFocus } from 'comun/clip-focus.svelte.ts';
	import { GameBrowser } from 'comun/game-browser.svelte.ts';

	let { system, name, games, query, clip, favorites = [], onquery }: GameListProps = $props();

	const clips = new ClipFocus();

	// svelte-ignore state_referenced_locally
	const list = new GameBrowser(
		() => system,
		() => games,
		query
	);
	$effect(() => {
		void list.askCovers(
			system,
			list.shown.map((g) => g.file)
		);
	});

	let telling: ReturnType<typeof setTimeout> | undefined;
	/** The address follows once the typing stops; going into a game, not any more. */
	const leave = () => clearTimeout(telling);
	onDestroy(() => {
		leave();
		clips.leave();
		list.stop();
	});

	function choose(letter: string | null) {
		leave();
		list.query = { letter, search: '' };
		onquery(list.query);
	}
	function write(search: string) {
		leave();
		list.query = { letter: null, search };
		telling = setTimeout(() => onquery(list.query), 300);
	}

	const letterClass = (on: boolean) => [
		'min-w-9 rounded-md px-2 py-1.5 text-sm font-semibold',
		on ? 'bg-lime-400 text-zinc-950' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
	];
</script>

<a href="/juegos" class="text-sm text-zinc-400 hover:text-white">← Juegos</a>
<h1 class="mt-2 mb-6 text-2xl font-bold">{name}</h1>

{#if list.long}
	<div class="mb-6 flex flex-col gap-3">
		<input
			type="search"
			bind:value={() => list.query.search, write}
			placeholder="Buscar un juego"
			aria-label="Buscar un juego"
			class="w-full rounded-md border-zinc-700 bg-zinc-900 py-2 sm:max-w-sm"
		/>
		<div class="flex flex-wrap gap-1.5" role="group" aria-label="Por la primera letra">
			<button
				class={letterClass(!list.query.letter && !list.query.search.trim())}
				aria-pressed={!list.query.letter && !list.query.search.trim()}
				onclick={() => choose(null)}>Todos</button
			>
			{#each list.letters as letter (letter)}
				<button
					class={letterClass(list.query.letter === letter)}
					aria-pressed={list.query.letter === letter}
					aria-label={letter === '#' ? 'Números y signos' : letter}
					onclick={() => choose(letter)}>{letter}</button
				>
			{/each}
		</div>
		<p class="text-sm text-zinc-400" aria-live="polite">
			{list.found.length.toLocaleString('es')}
			{list.found.length === 1 ? 'juego' : 'juegos'}
		</p>
	</div>
{/if}

<!-- The boxes of the games shown (those further down, when they are): being looked for, or found. -->
<p class="mb-4 min-h-5 text-sm text-zinc-400">
	{#if list.progress.done < list.progress.of && list.resumesAt}
		Carátulas: {list.progress.found} de {list.progress.of}. GitHub pide esperar: las demás se
		buscarán a las {list.resumesAt.toLocaleTimeString('es', {
			hour: '2-digit',
			minute: '2-digit'
		})}.
	{:else if list.progress.done < list.progress.of && !list.failed}
		Buscando carátulas: {list.progress.done} de {list.progress.of}
	{:else if list.failed}
		No se pudieron buscar todas las carátulas: se intentará al volver a abrir la página.
	{:else if list.progress.found < list.progress.of}
		Carátulas: {list.progress.found} de {list.progress.of}. De los demás juegos no hay en libretro.
	{/if}
</p>

<div class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
	{#each list.shown as g (g.file)}
		<a
			href="/juegos/{encodeURIComponent(system)}/{encodeURIComponent(g.file)}"
			class="group block"
			onclick={leave}
			{...clip ? clips.on(g.file) : {}}
		>
			<div class="relative aspect-square overflow-hidden rounded-lg bg-zinc-800">
				{#if list.covers[g.file]}
					<img
						src={list.covers[g.file]}
						alt=""
						loading="lazy"
						onerror={() => list.noPicture(g.file)}
						class="h-full w-full object-contain"
					/>
				{:else}
					<span
						class={[
							'flex h-full items-center justify-center text-zinc-600',
							list.covers[g.file] === undefined &&
								!list.failed &&
								!list.resumesAt &&
								'motion-safe:animate-pulse'
						]}><SectionIcon name="juegos" class="h-1/3 w-1/3" /></span
					>
				{/if}
				{#if clip && clips.shown === g.file}<GameClip src={clip(g.file)} />{/if}
				{#if favorites.includes(g.file)}<FavoriteStar class="top-1.5 right-1.5 h-7 w-7" />{/if}
			</div>
			<p class="mt-1 truncate text-sm group-hover:text-lime-300">{g.title}</p>
			{#if g.detail}<p class="truncate text-xs text-zinc-400">{g.detail}</p>{/if}
		</a>
	{/each}
</div>
{#if list.shown.length < list.found.length}
	{#key list.shown.length}
		<div {@attach list.atEnd}></div>
	{/key}
{/if}
