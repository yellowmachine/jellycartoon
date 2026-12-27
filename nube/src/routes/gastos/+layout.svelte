<script lang="ts">
	import { page } from '$app/state';
	import Calculator from '#lib/components/Calculator.svelte';
	import { calculator } from '#lib/calculator.svelte.ts';

	let { children } = $props();
</script>

<!-- On all of Dinero's tabs, with the same stack from one to another. -->
{#if page.data.user}
	{#key page.data.user.id}<Calculator user={page.data.user.id} />{/key}
{/if}

{@render children()}

<!-- What the calculator's panel takes, at the end: what is under it can be reached. -->
{#if calculator.open}<div aria-hidden="true" style:height="{calculator.panelHeight}px"></div>{/if}
