<script lang="ts">
	import MainGamepads from '#lib/components/MainGamepads.svelte';
	import TvHeader from '#lib/components/TvHeader.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Mando principal · JellyCartoon</title>
</svelte:head>

<TvHeader title="Mando principal" />

<MainGamepads all={data.all} systems={data.systems} message={form?.message} tv />
