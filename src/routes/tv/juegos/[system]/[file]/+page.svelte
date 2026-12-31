<script lang="ts">
	import TvNotice from '#lib/components/TvNotice.svelte';
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Backdrop from 'comun/components/Backdrop.svelte';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import SaveDeleteButton from 'comun/components/games/SaveDeleteButton.svelte';
	import GameFavoriteButton from '#lib/components/GameFavoriteButton.svelte';
	import TvHeader from '#lib/components/TvHeader.svelte';
	import { formatPlayed } from 'comun/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	/** What each of a game's pictures is (games.ts' PICTURES). */
	const LABELS: Record<string, string> = {
		titulo: 'Título',
		captura: 'Captura',
		caratula: 'Carátula',
		mia: 'Mi captura'
	};

	const when = (iso: string) =>
		new Date(iso).toLocaleString('es', {
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			hour: '2-digit',
			minute: '2-digit'
		});

	/** The saved games deleted here, until the page is read again. */
	let deleted = $state<number[]>([]);
	let problem = $state(false);
	const saves = $derived(data.saves.filter((s) => !deleted.includes(s.id)));
	let savesGrid = $state<HTMLElement>();

	/**
	 * The remote needs something with the focus: the card that took its place or, with none left,
	 * «Jugar». Never another bin, where a second OK would delete that one too.
	 */
	async function saveDeleted(id: number, index: number) {
		problem = false;
		deleted.push(id);
		await tick();
		const cards = savesGrid?.querySelectorAll<HTMLElement>('a');
		(
			cards?.[Math.min(index, cards.length - 1)] ??
			document.querySelector<HTMLElement>('[data-focus]')
		)?.focus();
	}

	const facts = (info: NonNullable<Awaited<typeof data.info>>) =>
		[info.year, info.developers.join(', '), info.genres.join(', '), info.modes.join(', ')].filter(
			Boolean
		);
</script>

<svelte:head>
	<title>{data.title} · JellyCartoon</title>
</svelte:head>

{#await data.backdrop then backdrop}
	{#if backdrop || data.clip}
		<Backdrop src={backdrop} video={data.clip} pixelated />
	{/if}
{/await}

<TvHeader title={data.title} />

{#if form && 'message' in form}
	<TvNotice>{form.message}</TvNotice>
{:else if form && 'opened' in form}
	<TvNotice tone="info">{form.opened}</TvNotice>
{/if}

<div class="mb-12 grid grid-cols-3 gap-12">
	<div>
		<a
			href="{page.url.pathname}/jugar"
			data-focus
			class="flex items-center gap-5 rounded-2xl border-2 border-lime-400/40 bg-zinc-900/90 p-6 transition duration-200 focus-visible:scale-105 focus-visible:border-lime-300 focus-visible:bg-zinc-800"
		>
			<span
				class="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-lime-500/20 text-lime-300"
				><SectionIcon name="juegos" class="h-9 w-9" /></span
			>
			<span>
				<span class="block text-4xl font-semibold">Jugar</span>
				<span class="block text-xl text-zinc-400">{data.system}</span>
			</span>
		</a>
		<GameFavoriteButton
			gameId={data.gameId}
			favorite={data.favorite}
			class="mt-4 flex w-full items-center gap-4 rounded-2xl border-2 border-white/10 bg-zinc-900/90 px-6 py-4 text-left text-2xl font-semibold transition duration-200 focus-visible:scale-105 focus-visible:border-amber-300 focus-visible:bg-zinc-800"
		/>
		{#if data.retrodeck}
			<!-- Instead of the browser: RetroDECK on the PC with the screen, with its own saves. -->
			<form method="post" action="?/retrodeck" use:enhance class="mt-4">
				<button
					class="flex w-full items-center gap-5 rounded-2xl border-2 border-white/10 bg-zinc-900/90 px-6 py-4 text-left transition duration-200 focus-visible:scale-105 focus-visible:border-sky-300 focus-visible:bg-zinc-800"
				>
					<span class="block text-2xl font-semibold">Jugar en RetroDECK</span>
				</button>
			</form>
		{/if}
		{#if data.played.seconds >= 60 && data.played.last}
			<p class="mt-4 text-xl text-zinc-300">
				Has jugado {formatPlayed(data.played.seconds)} · la última vez, {when(data.played.last)}
			</p>
		{/if}
		{#await data.pictures then pictures}
			{#if pictures.length}
				<h2 class="mt-8 mb-3 text-2xl font-semibold text-zinc-300">Fondo</h2>
				<form method="post" action="?/backdrop" use:enhance class="grid grid-cols-4 gap-3">
					{#each pictures as p (p.kind)}
						<button
							name="kind"
							value={p.kind}
							aria-pressed={p.chosen}
							class={[
								'rounded-lg border-2 p-1 text-center transition duration-200 focus-visible:scale-110 focus-visible:border-lime-300',
								p.chosen ? 'border-lime-400' : 'border-transparent'
							]}
						>
							<img
								src={p.url}
								alt=""
								class={[
									'aspect-[4/3] w-full rounded bg-zinc-800 object-contain',
									p.kind !== 'caratula' && 'pixelated'
								]}
							/>
							<span class="mt-1 block truncate text-base text-zinc-400">{LABELS[p.kind]}</span>
						</button>
					{/each}
				</form>
			{/if}
		{/await}
		<!-- Otherwise nobody would know: there is no button for it on the screen. -->
		<p class="mt-4 text-lg text-zinc-500">
			Para usar de fondo un momento del juego, pulsa Play/Pausa en el mando mientras juegas.
		</p>
	</div>

	<div class="col-span-2 min-w-0">
		{#await data.info}
			<p class="text-zinc-400">Buscando el juego en Wikipedia…</p>
		{:then info}
			{#if info?.status === 'found'}
				{@const lines = facts(info)}
				{#if lines.length}
					<p class="text-2xl text-zinc-400">{lines.join(' · ')}</p>
				{/if}
				{#if info.composers.length}
					<p class="mt-1 text-xl text-zinc-500">Música: {info.composers.join(', ')}</p>
				{/if}
				{#if info.synopsis}
					<p class="mt-5 line-clamp-6 leading-relaxed text-zinc-200">{info.synopsis}</p>
				{/if}
			{:else if info?.status === 'ambiguous'}
				<h2 class="mb-4 text-3xl font-semibold">¿Cuál es?</h2>
				<form method="post" action="?/choose" use:enhance class="flex flex-col gap-3">
					{#each info.candidates as c (c.id)}
						<button
							name="wikidataId"
							value={c.id}
							class="rounded-xl border-2 border-white/10 bg-zinc-900/90 px-5 py-3 text-left transition duration-200 focus-visible:scale-[1.02] focus-visible:bg-zinc-800"
						>
							<span class="font-semibold">{c.title}</span>
							{#if c.year}<span class="text-zinc-400"> ({c.year})</span>{/if}
							{#if c.description}
								<span class="block truncate text-xl text-zinc-400">{c.description}</span>
							{/if}
						</button>
					{/each}
				</form>
			{:else if info?.status === 'not_found'}
				<p class="text-zinc-500">No está en Wikidata.</p>
			{/if}
		{/await}
	</div>
</div>

{#if saves.length}
	<!--
		The picture opens the game at that moment. The bin goes under it and not over it: the gamepad's
		moves (tv-gamepad.ts) skip what lies inside what has the focus.
	-->
	<section class="mb-12">
		<h2 class="mb-4 text-3xl font-semibold">Partidas guardadas</h2>
		{#if problem}
			<TvNotice class="mb-4">No se pudo borrar la partida.</TvNotice>
		{/if}
		<div bind:this={savesGrid} class="grid grid-cols-5 gap-6">
			{#each saves as save, i (save.id)}
				<div class="group">
					<a href="{page.url.pathname}/jugar?partida={save.id}" class="tv-card">
						<div class="tv-frame aspect-[4/3]">
							{#if save.picture}
								<img
									src={save.picture}
									alt=""
									loading="lazy"
									class="pixelated h-full w-full object-cover"
								/>
							{:else}
								<span class="flex h-full items-center justify-center text-zinc-600"
									><SectionIcon name="juegos" class="h-1/3 w-1/3" /></span
								>
							{/if}
						</div>
					</a>
					<div class="mt-2 flex items-start gap-2">
						<p
							class="min-w-0 flex-1 text-xl group-has-[a:focus-visible]:text-lime-300 first-letter:uppercase"
						>
							{when(save.createdAt)}
						</p>
						<SaveDeleteButton
							saveId={save.id}
							label={when(save.createdAt)}
							class="h-14 w-14"
							ondeleted={() => saveDeleted(save.id, i)}
							onfailed={() => (problem = true)}
						/>
					</div>
				</div>
			{/each}
		</div>
	</section>
{/if}

{#if data.versions?.length}
	<section class="mb-12">
		<h2 class="mb-2 text-3xl font-semibold">Otras versiones</h2>
		<p class="mb-4 text-xl text-zinc-400">
			Esta es: {data.version}. Si no arranca o no va bien, prueba otra. Cada una tiene sus partidas.
		</p>
		<div class="grid grid-cols-2 gap-4">
			{#each data.versions as v (v.file)}
				<a
					href="/tv/juegos/{encodeURIComponent(page.params.system!)}/{encodeURIComponent(v.file)}"
					class="rounded-xl border-2 border-white/10 bg-zinc-900/90 px-5 py-3 transition duration-200 focus-visible:scale-[1.02] focus-visible:border-lime-300 focus-visible:bg-zinc-800"
				>
					<span class="block font-semibold"
						>{v.label}{#if v.saves}{' '}<span class="text-lime-300">· con partidas</span>{/if}</span
					>
					<span class="block truncate text-lg text-zinc-400">{v.name}</span>
				</a>
			{/each}
		</div>
	</section>
{/if}

<style>
	.pixelated {
		image-rendering: pixelated;
	}
</style>
