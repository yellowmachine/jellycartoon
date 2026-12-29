<!--
@component
A series' or a film's frame behind its whole page in the TV view, as the platforms do: over all the screen and
still while the page moves, sharp at the top and, going down, more and more blurred and dark. Two
copies of the image, one always blurred: only their opacity changes, by the page's scroll and
without JavaScript (scroll-driven animations), so that it is smooth on the living room's PC. Where
the browser has none, it stays as at the top. Shown once loaded; with none, nothing.
-->
<script lang="ts" module>
	export interface TvBackdropProps {
		/** The frame's address. */
		src: string;
	}
</script>

<script lang="ts">
	let { src }: TvBackdropProps = $props();

	let loaded = $state(false);
	let failed = $state(false);
	let sharp = $state<HTMLImageElement>();
	$effect(() => {
		void src;
		loaded = false;
		failed = false;
		// Loaded before the page came to life: its `load` was missed (as in Backdrop.svelte).
		if (sharp?.complete) {
			if (sharp.naturalWidth) loaded = true;
			else failed = true;
		}
	});
</script>

{#if !failed}
	<div
		class={[
			'pointer-events-none fixed inset-0 -z-10 overflow-hidden transition-opacity duration-700',
			loaded ? 'opacity-100' : 'opacity-0'
		]}
		aria-hidden="true"
	>
		<img {src} alt="" class="blurred absolute inset-0 h-full w-full object-cover" />
		<img
			{src}
			alt=""
			class="sharp absolute inset-0 h-full w-full object-cover"
			bind:this={sharp}
			onload={() => (loaded = true)}
			onerror={() => (failed = true)}
		/>
		<!-- Dark where the words are: the left, and the bottom, where the episodes begin. -->
		<div class="words absolute inset-0"></div>
		<div class="dark absolute inset-0"></div>
	</div>
{/if}

<style>
	img {
		object-position: center 30%;
	}
	.blurred {
		filter: blur(32px) saturate(1.2);
		transform: scale(1.1);
	}
	.words {
		background:
			linear-gradient(
				to right,
				color-mix(in oklab, var(--color-zinc-950) 92%, transparent),
				color-mix(in oklab, var(--color-zinc-950) 70%, transparent) 35%,
				transparent 70%
			),
			linear-gradient(
				to top,
				color-mix(in oklab, var(--color-zinc-950) 95%, transparent),
				transparent 45%
			);
	}
	.dark {
		background: var(--color-zinc-950);
		opacity: 0;
	}
	@supports (animation-timeline: scroll()) {
		.sharp,
		.dark {
			will-change: opacity;
			/* Not `animation`: without its name, the build's minifier leaves it at `none`. */
			animation-timing-function: linear;
			animation-fill-mode: both;
			animation-timeline: scroll(root);
			animation-range: 0 60vh;
		}
		.sharp {
			animation-name: away;
		}
		.dark {
			animation-name: darken;
		}
	}
	@keyframes away {
		to {
			opacity: 0;
		}
	}
	@keyframes darken {
		to {
			opacity: 0.65;
		}
	}
</style>
