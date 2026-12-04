<script lang="ts">
	import { page } from '$app/state';
	import TvHeader from '#lib/components/TvHeader.svelte';
	import TvPoster from '#lib/components/TvPoster.svelte';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.name} · JellyCartoon</title>
</svelte:head>

<TvHeader title={data.name} />

<div class="grid grid-cols-4 gap-8">
	{#each data.games as g (g.file)}
		<a
			href="/tv/juegos/{encodeURIComponent(page.params.system!)}/{encodeURIComponent(g.file)}"
			class="group tv-card"
		>
			<!-- Its box, whole: some are wider than tall, some taller. -->
			{#await data.covers}
				{@render poster(null)}
			{:then covers}
				{@render poster(covers[g.file] ?? null)}
			{/await}
			{#snippet poster(src: string | null)}
				<TvPoster
					{src}
					shape="square"
					fit="contain"
					heading={g.title}
					accent="group-focus-visible:text-lime-300"
				>
					{#snippet fallback()}<SectionIcon name="juegos" class="h-1/3 w-1/3" />{/snippet}
				</TvPoster>
			{/snippet}
		</a>
	{/each}
</div>
