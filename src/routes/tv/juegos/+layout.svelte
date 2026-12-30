<script lang="ts">
	import '@fontsource/press-start-2p/latin-400.css';
	import { page } from '$app/state';
	import { consoleColor } from '#lib/console-colors.ts';
	import type { LayoutProps } from './$types';

	/** The games' section, as an arcade: pixel titles and each console's colour (layout.css). */
	let { children }: LayoutProps = $props();

	const color = $derived(
		consoleColor(page.url.pathname.endsWith('/steam') ? 'steam' : page.params.system)
	);
</script>

<div class="retro retro-tv" style:--retro={color}>
	<div class="retro-grid" aria-hidden="true"></div>
	{@render children()}
</div>
