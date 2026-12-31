<script lang="ts">
	import { page } from '$app/state';
	import GameFavoriteButton from '#lib/components/GameFavoriteButton.svelte';
	import GameCard from 'comun/components/games/GameCard.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.title} · JellyCartoon</title>
</svelte:head>

<GameCard
	system={page.params.system!}
	file={page.params.file!}
	game={data}
	backdrop={data.backdrop}
	clip={data.clip}
	info={data.info}
>
	{#snippet actions()}
		<GameFavoriteButton
			gameId={data.gameId}
			favorite={data.favorite}
			class="inline-flex items-center gap-2 rounded-lg bg-zinc-800/90 px-5 py-3 font-semibold hover:bg-zinc-700"
		/>
	{/snippet}
</GameCard>
