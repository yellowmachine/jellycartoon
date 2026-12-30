<!--
@component
A frame behind the top of a series' or a film's page, as the platforms do (from under the
app's bar, the page's <main> being its box; the whole screen in the TV view): sharp at the top,
more and more blurred and dark going down, until it is the page's own background. Two copies
of the image: the sharp one fades out over the blurred one. As wide as the page's content,
fading out at its sides on a wide screen: a frame is not made for a whole wide screen. Shown
once loaded; with none (not made yet, or no episode to take it from), nothing.
-->
<script lang="ts" module>
	export interface BackdropProps {
		/** The frame's address; null, only the video. */
		src: string | null;
		/** A video without sound over it, once it plays (a game's, #817). */
		video?: string | null;
		/** A small image, such as a game console's screen, enlarged without smoothing. */
		pixelated?: boolean;
	}
</script>

<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';

	let { src, video = null, pixelated = false }: BackdropProps = $props();

	let playing = $state(false);
	/** Not for who asks for less motion. */
	const still = new MediaQuery('(prefers-reduced-motion: reduce)');

	let loaded = $state(false);
	let failed = $state(false);
	let sharp = $state<HTMLImageElement>();
	$effect(() => {
		void src;
		loaded = false;
		failed = !src;
		// Loaded before the page came to life (from the server, on a slow device such as the living
		// room's): its `load` was missed, and it would stay hidden.
		if (sharp?.complete) {
			if (sharp.naturalWidth) loaded = true;
			else failed = true;
		}
	});
</script>

{#if !failed || video}
	<div
		class="pointer-events-none absolute inset-x-0 top-0 -z-10 flex justify-center"
		aria-hidden="true"
	>
		<div
			class={[
				'sides relative h-[26rem] w-full max-w-6xl overflow-hidden transition-opacity duration-700 sm:h-[32rem]',
				loaded || playing ? 'opacity-100' : 'opacity-0'
			]}
		>
			{#if src && !failed}
				<img
					{src}
					alt=""
					referrerpolicy="no-referrer"
					class="blurred absolute inset-0 h-full w-full object-cover"
				/>
				<img
					{src}
					alt=""
					referrerpolicy="no-referrer"
					class="sharp absolute inset-0 h-full w-full object-cover"
					class:pixelated
					bind:this={sharp}
					onload={() => (loaded = true)}
					onerror={() => (failed = true)}
				/>
			{/if}
			{#if video && !still.current}
				<video
					src={video}
					muted
					autoplay
					loop
					playsinline
					disablepictureinpicture
					tabindex="-1"
					onplaying={() => (playing = true)}
					class={[
						'sharp absolute inset-0 h-full w-full object-cover transition-opacity duration-700',
						playing ? 'opacity-100' : 'opacity-0'
					]}
				></video>
			{/if}
			<!-- Darker going down, so the page's text reads over it, ending in the page's own colour. -->
			<div class="veil absolute inset-0"></div>
		</div>
	</div>
{/if}

<style>
	/* Thicker with a light theme (themes.ts), whose text is dark. */
	.veil {
		background: linear-gradient(
			to bottom,
			color-mix(in oklab, var(--color-zinc-950) var(--velo-alto, 45%), transparent),
			color-mix(in oklab, var(--color-zinc-950) var(--velo-medio, 75%), transparent),
			var(--color-zinc-950)
		);
	}
	img,
	video {
		object-position: center 30%;
	}
	.sharp {
		mask-image: linear-gradient(to bottom, black 0%, black 25%, transparent 75%);
	}
	.pixelated {
		image-rendering: pixelated;
	}
	.blurred {
		filter: blur(28px) saturate(1.2);
		transform: scale(1.1);
	}
	/* Wider than the content: its sides fade into the page. */
	@media (min-width: 72rem) {
		.sides {
			mask-image: linear-gradient(to right, transparent, black 12%, black 88%, transparent);
		}
	}
</style>
