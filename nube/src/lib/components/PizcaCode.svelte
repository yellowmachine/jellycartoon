<script lang="ts">
	import { highlightPizca } from '#lib/pizca/highlight.ts';

	/** A proposal's Pizca code (#711), coloured as Ruby: to see what the AI understood, while Pizca is young. */
	let { code }: { code: string } = $props();
</script>

<details class="mt-1 text-xs">
	<summary class="cursor-pointer text-zinc-500">Código Pizca</summary>
	<div
		class="mt-1 overflow-x-auto rounded bg-zinc-950 p-2 font-mono leading-snug whitespace-pre text-zinc-200"
	>
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- every piece escaped by highlightPizca. -->
		{@html highlightPizca(code.trim())}
	</div>
</details>
