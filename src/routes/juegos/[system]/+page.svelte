<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import GameList from 'comun/components/games/GameList.svelte';
	import { queryOf, withQuery } from 'comun/game-list.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.name} · Juegos · JellyCartoon</title>
</svelte:head>

<GameList
	system={page.params.system!}
	name={data.name}
	games={data.games}
	favorites={data.favorites}
	clip={(file) =>
		`/api/juegos/video/${encodeURIComponent(page.params.system!)}/${encodeURIComponent(file)}`}
	query={queryOf(page.url.searchParams)}
	onquery={(query) => goto(withQuery(page.url, query), { replace: true, reset: false })}
/>
