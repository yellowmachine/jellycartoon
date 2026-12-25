<script lang="ts">
	import { page } from '$app/state';
	import MusicBackground from 'comun/components/MusicBackground.svelte';
	import { vista } from '#lib/vista.svelte.ts';
	import SeguirAqui from '#lib/components/SeguirAqui.svelte';
	import TabIcon from '#lib/components/TabIcon.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	/**
	 * The same three tabs whatever the source (#534, phase 3): the house's music, or the family's own
	 * bucket under /musica/tu-musica, as chosen in Ajustes → Para mí.
	 */
	const own = $derived(data.source === 'propia');
	const base = $derived(own ? '/musica/tu-musica' : '/musica');
	const onLists = $derived(
		page.url.pathname.startsWith('/musica/listas') ||
			page.url.pathname.startsWith('/musica/tu-musica/listas')
	);
	const onFolders = $derived(
		page.url.pathname.startsWith('/musica/carpetas') ||
			page.url.pathname.startsWith('/musica/tu-musica/carpetas')
	);
	/** What plays and comes next (it was a panel under the player). */
	const onQueue = $derived(page.url.pathname.startsWith('/musica/cola'));
	/** Into the family's own bucket (#786): the grown-ups, not from the wall. */
	const onUpload = $derived(page.url.pathname.startsWith('/musica/tu-musica/subir'));
	const canUpload = $derived(own && !data.family?.kid && !vista.kiosk);
	const onAlbums = $derived(!onLists && !onFolders && !onQueue && !onUpload);
	const tab = (selected: boolean) => [
		'flex shrink-0 items-center gap-1.5 border-b-2 px-1 pb-2 text-sm',
		selected ? 'border-amber-500 text-white' : 'border-transparent text-zinc-400 hover:text-white'
	];
</script>

<!-- As jellycartoon's (#253): without its speakers here, only this device. -->
<MusicBackground snapcast={false} />

<!-- Tabs that are links: each view has its own address, and «back» works. -->
<!-- Sideways on a phone, with their icons: a line that is a shadow, as AgendaTabs. -->
<!-- In view under the bar (--header-h, its layout's) while scrolling, as Ajustes'. -->
<div
	class="sticky z-[5] -mx-4 mb-6 bg-zinc-950/90 px-4 pt-2 backdrop-blur"
	style:top="var(--header-h, 0px)"
>
	<nav class="flex gap-6 overflow-x-auto shadow-[inset_0_-1px_0] shadow-zinc-800">
		<a href={base} class={tab(onAlbums)} aria-current={onAlbums ? 'page' : undefined}
			><TabIcon href={base} />Álbumes</a
		>
		<a href="/musica/listas" class={tab(onLists)} aria-current={onLists ? 'page' : undefined}
			><TabIcon href="/musica/listas" />Listas</a
		>
		<!-- The music as it is on disk (or in the bucket), with what has no album (podcasts, talks). -->
		<a href="{base}/carpetas" class={tab(onFolders)} aria-current={onFolders ? 'page' : undefined}
			><TabIcon href="{base}/carpetas" />Carpetas</a
		>
		<a href="/musica/cola" class={tab(onQueue)} aria-current={onQueue ? 'page' : undefined}
			><TabIcon href="/musica/cola" />Cola</a
		>
		{#if canUpload}
			<a
				href="/musica/tu-musica/subir"
				class={[tab(onUpload), 'ml-auto']}
				aria-current={onUpload ? 'page' : undefined}
				><TabIcon href="/musica/tu-musica/subir" />Subir</a
			>
		{/if}
	</nav>
</div>

{#if !data.family?.kid && !vista.kiosk}<SeguirAqui />{/if}

{#if !own && (data.houseProblem || data.passProblem)}
	<p class="mb-6 rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
		La música es la de casa: {data.houseProblem ?? data.passProblem}
	</p>
{/if}

{@render children()}
