<script lang="ts">
	import { page } from '$app/state';
	import VoicePanel from '#lib/components/VoicePanel.svelte';
	import ConIa from '#lib/components/ConIa.svelte';
	import { aiReady } from '#lib/ai-state.ts';
</script>

<svelte:head>
	<title>Hablar · Seilide</title>
</svelte:head>

<!-- Without the family's AI, said why: speaking would only fail (lib/ai-state.ts). -->
{#if aiReady(page.data.ai)}
	<VoicePanel />
{:else}
	<div class="mx-auto max-w-2xl px-4 py-6">
		<ConIa para="hablar con la voz" />
	</div>
{/if}
