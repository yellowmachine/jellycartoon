<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * What a card of the TV view shows: its picture and, under it, its name and a line more. The
	 * link or button around it carries `tv-card` (layout.css): with the focus it grows and the
	 * picture gets a white ring, not the outline around picture and text.
	 *
	 * The picture fades in once it has loaded, over a soft glow meanwhile. Without one, or if it
	 * fails, `fallback` (a section's icon) or the name on a gradient.
	 */
	let {
		src = null,
		shape = 'video',
		fit = 'cover',
		heading,
		detail = null,
		progress = null,
		badge = null,
		accent = '',
		fallback,
		children
	}: {
		src?: string | null;
		shape?: 'video' | 'square' | 'poster';
		fit?: 'cover' | 'contain';
		heading: string;
		detail?: string | null;
		/** Watched so far, 0 to 1: a bar at the bottom of the picture. */
		progress?: number | null;
		/** A word in the top corner, with a tick: «Visto». */
		badge?: string | null;
		/** The heading's colour with the focus, as a whole class: its section's. */
		accent?: string;
		fallback?: Snippet;
		/** Over the picture: an episode's preview. */
		children?: Snippet;
	} = $props();

	let img = $state<HTMLImageElement>();
	let loaded = $state(false);
	let failed = $state(false);

	// Another picture in the same card (a list that changes): it loads again.
	$effect.pre(() => {
		void src;
		loaded = false;
		failed = false;
	});
	// Already in the cache when the page hydrates: its load came before the handler.
	$effect(() => {
		if (img?.complete && img.naturalWidth) loaded = true;
	});

	const aspect = { video: 'aspect-video', square: 'aspect-square', poster: 'aspect-[2/3]' };
</script>

<div class={['tv-frame', aspect[shape], !loaded && src && !failed && 'animate-pulse']}>
	{#if src && !failed}
		<img
			bind:this={img}
			{src}
			alt=""
			loading="lazy"
			onload={() => (loaded = true)}
			onerror={() => (failed = true)}
			class={[
				'h-full w-full transition-opacity duration-500',
				fit === 'cover' ? 'object-cover' : 'object-contain',
				loaded ? 'opacity-100' : 'opacity-0'
			]}
		/>
	{:else if fallback}
		<span
			class="flex h-full items-center justify-center bg-gradient-to-br from-zinc-700 to-zinc-900 text-zinc-500"
			>{@render fallback()}</span
		>
	{:else}
		<span
			class="flex h-full items-center justify-center bg-gradient-to-br from-zinc-700 to-zinc-900 p-6 text-center"
		>
			<span class="line-clamp-3 text-3xl font-bold text-zinc-200">{heading}</span>
		</span>
	{/if}
	{@render children?.()}
	{#if badge}
		<span
			class="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-zinc-950/80 py-1 pr-3.5 pl-2.5 text-lg font-medium backdrop-blur-sm"
		>
			<svg
				viewBox="0 0 24 24"
				class="h-5 w-5 text-emerald-400"
				fill="none"
				stroke="currentColor"
				stroke-width="3"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg
			>
			{badge}
		</span>
	{:else if progress}
		<span class="absolute inset-x-0 bottom-0 h-1.5 bg-white/20">
			<span class="block h-full bg-amber-400" style:width="{Math.min(progress, 1) * 100}%"></span>
		</span>
	{/if}
</div>
<p class={['tv-card-heading mt-3 truncate font-semibold', accent]}>{heading}</p>
{#if detail}
	<p class="truncate text-xl text-zinc-400">{detail}</p>
{/if}
