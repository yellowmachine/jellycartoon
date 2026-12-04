<script lang="ts">
	import TvNotice from '#lib/components/TvNotice.svelte';
	import TvEpisode from '#lib/components/TvEpisode.svelte';
	import TvEpisodeMenu from '#lib/components/TvEpisodeMenu.svelte';
	import { pushState } from '$app/navigation';
	import TvHeader from '#lib/components/TvHeader.svelte';
	import { episodeLabel } from '#lib/episode-label.ts';
	import Backdrop from 'comun/components/Backdrop.svelte';
	import { backdropUrl } from '#lib/backdrop.svelte.ts';
	import { page } from '$app/state';
	import { formatDuration } from 'comun/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const info = $derived(data.info);
	const seasons = $derived([...new Set(data.episodes.map((e) => e.season))]);
	/** The one shown: where «Seguir» is, until another is chosen. */
	let chosen = $state<number | null>(null);
	const season = $derived(chosen ?? data.next?.season ?? seasons[0]);

	const years = $derived(
		info?.startYear
			? info.endYear && info.endYear !== info.startYear
				? `${info.startYear}–${info.endYear}`
				: info.endYear
					? `${info.startYear}`
					: `Desde ${info.startYear}`
			: null
	);
	const plural = (n: number | null, one: string, many: string) =>
		n ? `${n} ${n === 1 ? one : many}` : null;
	const facts = $derived(
		[
			years,
			plural(info?.seasons ?? null, 'temporada', 'temporadas'),
			plural(info?.episodes ?? null, 'capítulo', 'capítulos')
		].filter(Boolean)
	);
	const hasCard = $derived(Boolean(info && (facts.length || info.synopsis)));

	/**
	 * The remote's Menú on an episode: its options, as a step in the history so Back closes them.
	 * The episode had the focus, and gets it back if the menu's own closing could not give it.
	 */
	let opener: HTMLElement | null = null;
	function openMenu(id: number, from: HTMLElement) {
		opener = from;
		pushState('', { episodeMenu: id });
	}
	const menuFor = $derived(data.episodes.find((e) => e.id === page.state.episodeMenu) ?? null);
	$effect(() => {
		if (!menuFor && opener) {
			if (document.activeElement !== opener) opener.focus();
			opener = null;
		}
	});
	/** Before it, of its kind (extras with extras), one not watched yet. */
	function anyBefore(ep: { id: number; season: number }) {
		const kind = data.episodes.filter((e) => (e.season === 0) === (ep.season === 0));
		return kind
			.slice(
				0,
				kind.findIndex((e) => e.id === ep.id)
			)
			.some((e) => !e.completed);
	}
</script>

<svelte:head>
	<title>{data.title} · JellyCartoon</title>
</svelte:head>

<Backdrop src={backdropUrl('serie', Number(page.params.id))} />

<TvHeader title={data.title} />

{#if form && 'message' in form}
	<TvNotice>{form.message}</TvNotice>
{/if}

<!-- «Seguir» small on the left, the card on the right; watched to the end, the card alone. -->
{#if data.next || hasCard}
	<div class="mb-12 grid grid-cols-3 gap-12">
		{#if data.next}
			<div>
				<p class="mb-3 text-3xl font-semibold text-amber-400">
					{data.started ? 'Seguir' : 'Empezar'}
				</p>
				<TvEpisode
					id={data.next.id}
					heading={episodeLabel(data.next)}
					detail={formatDuration(data.next.durationSec)}
					positionSec={data.next.positionSec}
					durationSec={data.next.durationSec}
					onmenu={(from) => openMenu(data.next!.id, from)}
				/>
			</div>
		{/if}
		{#if hasCard && info}
			<div class={['min-w-0', data.next ? 'col-span-2' : 'col-span-3']}>
				{#if facts.length}
					<p class="text-2xl text-zinc-400">{facts.join(' · ')}</p>
				{/if}
				{#if info.originalTitle && info.originalTitle !== data.title}
					<p class="mt-1 text-xl text-zinc-500 italic">{info.originalTitle}</p>
				{/if}
				{#if info.synopsis}
					<p class="mt-5 line-clamp-6 leading-relaxed text-zinc-200">{info.synopsis}</p>
				{/if}
			</div>
		{/if}
	</div>
{/if}

<div class="mb-6 flex flex-wrap items-center gap-x-8 gap-y-4">
	<h2 class="text-3xl font-semibold">Capítulos</h2>
	{#if seasons.length > 1}
		<!-- One season at a time: with a remote, a long list is many presses away. -->
		<div class="flex flex-wrap gap-3" role="group" aria-label="Temporada">
			{#each seasons as s (s)}
				<button
					class={[
						'rounded-full px-5 py-2 text-xl font-semibold transition duration-200 focus-visible:scale-110',
						s === season ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-800 text-zinc-200'
					]}
					aria-pressed={s === season}
					onclick={() => (chosen = s)}>{s === 0 ? 'Extras' : `T${s}`}</button
				>
			{/each}
		</div>
	{/if}
</div>

<div class="grid grid-cols-4 gap-8">
	{#each data.episodes.filter((e) => e.season === season) as ep (ep.id)}
		<TvEpisode
			id={ep.id}
			heading={episodeLabel(ep, { season: false })}
			detail={formatDuration(ep.durationSec)}
			positionSec={ep.positionSec}
			durationSec={ep.durationSec}
			completed={ep.completed}
			onmenu={(from) => openMenu(ep.id, from)}
		/>
	{/each}
</div>

{#if menuFor}
	<TvEpisodeMenu
		id={menuFor.id}
		heading={menuFor.season === 0
			? `Extras ${episodeLabel(menuFor, { season: false })}`
			: episodeLabel(menuFor)}
		started={Boolean(menuFor.positionSec)}
		completed={Boolean(menuFor.completed)}
		upTo={anyBefore(menuFor)}
	/>
{/if}
