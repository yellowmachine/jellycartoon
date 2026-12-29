<!--
@component
The menu of an episode's or a film's card: three upright dots, quiet beside its title. Their circle
shows on hover and while the menu is open. With a finger, the place to touch is bigger.
-->
<script lang="ts" module>
	import type { ActionMenuProps } from 'comun/components/ActionMenu.svelte';

	export type DotsMenuProps = Pick<ActionMenuProps, 'id' | 'children'>;
</script>

<script lang="ts">
	import ActionMenu from 'comun/components/ActionMenu.svelte';

	let { id, children }: DotsMenuProps = $props();
</script>

{#snippet dots()}
	<svg viewBox="0 0 24 24" class="h-5 w-5" fill="currentColor" aria-hidden="true">
		<circle cx="12" cy="5.5" r="1.9" />
		<circle cx="12" cy="12" r="1.9" />
		<circle cx="12" cy="18.5" r="1.9" />
	</svg>
{/snippet}

<ActionMenu
	{id}
	{children}
	icon={dots}
	buttonClass="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-700/70 hover:text-white has-[+:popover-open]:bg-zinc-700/70 has-[+:popover-open]:text-white pointer-coarse:h-11 pointer-coarse:w-11"
/>
