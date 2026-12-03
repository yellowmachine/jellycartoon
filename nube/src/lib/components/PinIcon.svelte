<script lang="ts">
	/**
	 * A pin (Lucide's pin, ISC): the header's button that pins a page to the home page (#691), and
	 * the same drawing where the text speaks of it. Filled, the page already pinned.
	 */
	let { filled = false, class: className = 'h-6 w-6' }: { filled?: boolean; class?: string } =
		$props();
</script>

<svg
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.75"
	stroke-linecap="round"
	stroke-linejoin="round"
	class={className}
	aria-hidden="true"
>
	<path d="M12 17v5" />
	<path
		fill={filled ? 'currentColor' : 'none'}
		d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"
	/>
</svg>
