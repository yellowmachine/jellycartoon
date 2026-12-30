<script lang="ts">
	import '@fontsource/press-start-2p/latin-400.css';
	import type { LayoutProps } from './$types';

	/** The games' section: pixel titles, as in the TV view (layout.css), but soberer. */
	let { children }: LayoutProps = $props();
</script>

<div class="retro">
	{@render children()}
</div>
