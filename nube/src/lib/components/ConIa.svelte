<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { AI_KEY_PAGE, AI_KEY_WORDS, type AiState } from '#lib/ai-state.ts';

	/**
	 * What needs the family's AI (lib/ai-state.ts), the same everywhere: with it ready, what is
	 * inside; without, said why and what to do, to who runs the family (Ajustes → Conexiones) or to
	 * the rest (who runs it puts it). `quiet`, nothing instead: a button within a page that works
	 * without the AI, which would only be noise.
	 */
	let {
		para,
		quiet = false,
		children
	}: {
		/** What it is for, after «Para»: «preparar deberes». */
		para: string;
		quiet?: boolean;
		children?: Snippet;
	} = $props();

	const ai = $derived(page.data.ai as AiState | undefined);
	const admin = $derived(Boolean(page.data.family?.admin));
	/** Its why as a sentence goes on: «no queda saldo…». */
	const why = $derived(
		ai?.status === 'parada' ? ai.why.charAt(0).toLocaleLowerCase('es') + ai.why.slice(1) : ''
	);
</script>

{#if ai?.status === 'lista'}
	{@render children?.()}
{:else if !quiet}
	<p class="rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-300" role="status">
		{#if ai?.status === 'parada'}
			Para {para} hace falta la IA de la familia, y está parada: {why}.
			{admin
				? 'Lo explica el aviso de arriba.'
				: 'Quien administra la familia tiene el aviso para ponerla en marcha.'}
		{:else if admin}
			Para {para} hace falta la IA de la familia: pon la clave de OpenRouter en
			<a href={AI_KEY_PAGE} class="text-amber-400 hover:underline">{AI_KEY_WORDS}</a>.
		{:else}
			Para {para} hace falta la IA de la familia: quien la administra pone la clave de OpenRouter en sus
			Ajustes.
		{/if}
	</p>
{/if}
