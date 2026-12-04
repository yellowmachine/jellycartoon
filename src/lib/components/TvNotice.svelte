<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A notice of the TV view, the same on every page: what went wrong (`error`), or what is
	 * happening (`info`, «Abriendo…»). Read out by screen readers as it appears.
	 */
	let {
		tone = 'error',
		class: className = 'mb-8',
		children
	}: { tone?: 'error' | 'info'; class?: string; children: Snippet } = $props();
</script>

<p
	role={tone === 'error' ? 'alert' : 'status'}
	class={[
		'flex items-center gap-4 rounded-2xl border px-6 py-4 text-2xl backdrop-blur',
		tone === 'error'
			? 'border-red-400/30 bg-red-950/70 text-red-100'
			: 'border-sky-400/30 bg-sky-950/60 text-sky-100',
		className
	]}
>
	<svg
		viewBox="0 0 24 24"
		class={['h-8 w-8 shrink-0', tone === 'error' ? 'text-red-300' : 'text-sky-300']}
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<circle cx="12" cy="12" r="10" />
		{#if tone === 'error'}
			<path d="M12 8v4M12 16h.01" />
		{:else}
			<path d="M12 16v-4M12 8h.01" />
		{/if}
	</svg>
	<span class="min-w-0">{@render children()}</span>
</p>
