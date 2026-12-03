<script lang="ts">
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import { shortcutIcon } from '#lib/shortcuts.ts';

	/**
	 * A shortcut's icon (#691): its own picture (a station's logo) if it has one and it loads; else
	 * its section's icon; a page out of the bar, its name's first letter.
	 */
	let {
		shortcut,
		class: size = 'h-6 w-6'
	}: { shortcut: { path: string; name: string; icon: string | null }; class?: string } = $props();
	let failed = $state(false);
	const section = $derived(shortcutIcon(shortcut.path));
</script>

{#if shortcut.icon && !failed}
	<img
		src={shortcut.icon}
		alt=""
		loading="lazy"
		referrerpolicy="no-referrer"
		onerror={() => (failed = true)}
		class="{size} shrink-0 rounded object-contain"
	/>
{:else if section}
	<SectionIcon name={section} class="{size} shrink-0" />
{:else}
	<span class="{size} flex shrink-0 items-center justify-center font-bold"
		>{shortcut.name.slice(0, 1).toUpperCase()}</span
	>
{/if}
