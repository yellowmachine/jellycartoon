<script lang="ts">
	import { page } from '$app/state';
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
/>
