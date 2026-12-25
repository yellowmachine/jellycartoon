<script lang="ts">
	import { page } from '$app/state';
	import MusicBackground from 'comun/components/MusicBackground.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const onLists = $derived(page.url.pathname.startsWith('/musica/listas'));
	const onFolders = $derived(page.url.pathname.startsWith('/musica/carpetas'));
	/** What plays and comes next (it was a panel under the player). */
	const onQueue = $derived(page.url.pathname.startsWith('/musica/cola'));
	/** Files or folders from the browser (#776): adults only. */
	const onUpload = $derived(page.url.pathname.startsWith('/musica/subir'));
	const onAlbums = $derived(!onLists && !onFolders && !onQueue && !onUpload);
	const tab = (selected: boolean) => [
		'border-b-2 px-1 pb-2 text-sm',
		selected ? 'border-amber-500 text-white' : 'border-transparent text-zinc-400 hover:text-white'
	];
</script>

<MusicBackground snapcast={Boolean(page.data.snapcast)} />

<!-- Tabs that are links: each view has its own address, and «back» works. -->
<!-- In view under the bar (--header-h, its layout's) while scrolling, as Ajustes'. -->
<div
	class="sticky z-[5] -mx-4 mb-6 bg-zinc-950/90 px-4 pt-2 backdrop-blur"
	style:top="var(--header-h, 0px)"
>
	<nav class="flex gap-6 border-b border-zinc-800">
		<a href="/musica" class={tab(onAlbums)} aria-current={onAlbums ? 'page' : undefined}>Álbumes</a>
		<a href="/musica/listas" class={tab(onLists)} aria-current={onLists ? 'page' : undefined}
			>Listas</a
		>
		<!-- The music as it is on disk, with what has no album (podcasts, talks). -->
		<a href="/musica/carpetas" class={tab(onFolders)} aria-current={onFolders ? 'page' : undefined}
			>Carpetas</a
		>
		<a href="/musica/cola" class={tab(onQueue)} aria-current={onQueue ? 'page' : undefined}>Cola</a>
		{#if !page.data.kid}
			<a
				href="/musica/subir"
				class={[tab(onUpload), 'ml-auto']}
				aria-current={onUpload ? 'page' : undefined}>Subir</a
			>
		{/if}
	</nav>
</div>

{@render children()}
