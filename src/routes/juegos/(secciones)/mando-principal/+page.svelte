<script lang="ts">
	import MainGamepads from '#lib/components/MainGamepads.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Mando principal · Juegos · JellyCartoon</title>
</svelte:head>

<MainGamepads all={data.all} systems={data.systems} message={form?.message} />
