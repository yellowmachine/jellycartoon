<script lang="ts">
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import { pageIcon } from '#lib/nav.ts';

	/** A tab's drawing, by its address (nav.ts, TAB_ICONS): the same as a shortcut to it shows. */
	let { href }: { href: string } = $props();
	const icon = $derived(pageIcon(href));
</script>

{#if icon}<SectionIcon name={icon} class="h-4 w-4 shrink-0" />{/if}
