<!--
@component
A series' or a film's frame behind its whole page, as the platforms do, in the TV view and in the
browser: over all the screen and still while the page moves, sharp at the top and, going down, more
and more blurred and dark. Two copies of the image, one always blurred: only their opacity changes,
by the page's scroll and without JavaScript (scroll-driven animations), so that it is smooth on the
living room's PC. A browser without them blurs it at once on leaving the top. On a phone, only at
the top of the page and moving with it: over a tall screen, most of the frame would be cut off.
Shown once loaded; with none, nothing.
-->
<script lang="ts" module>
	export interface FullBackdropProps {
		/** The frame's address. */
		src: string;
		/** In the TV view: nothing but the words on the left and the rows below. */
		tv?: boolean;
	}
</script>

<script lang="ts">
	let { src, tv = false }: FullBackdropProps = $props();

	let loaded = $state(false);
	let failed = $state(false);
	let sharp = $state<HTMLImageElement>();
	/** Left the page's top, where the browser cannot follow the scroll by itself. */
	let away = $state(false);
	$effect(() => {
		if (CSS.supports('animation-timeline: scroll()')) return;
		const look = () => (away = scrollY > 120);
		look();
		addEventListener('scroll', look, { passive: true });
		return () => removeEventListener('scroll', look);
	});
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
			'frame pointer-events-none absolute inset-x-0 top-0 -z-10 h-[26rem] overflow-hidden transition-opacity duration-700 md:fixed md:inset-0 md:h-auto',
			away && 'away',
			!tv && 'page',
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
		background: linear-gradient(
			to bottom,
			color-mix(in oklab, var(--color-zinc-950) var(--velo-alto, 45%), transparent),
			color-mix(in oklab, var(--color-zinc-950) var(--velo-medio, 75%), transparent),
			var(--color-zinc-950)
		);
	}
	.dark {
		background: var(--color-zinc-950);
		opacity: 0;
	}
	/* A phone's: blurred going down, as Backdrop.svelte's. */
	@media (width < 48rem) {
		.sharp {
			mask-image: linear-gradient(to bottom, black 25%, transparent 75%);
		}
	}
	@media (width >= 48rem) {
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
		/* The browser's page has its tabs and buttons above, up to the right edge. */
		.page .words {
			background:
				linear-gradient(
					to right,
					color-mix(in oklab, var(--color-zinc-950) 92%, transparent),
					color-mix(in oklab, var(--color-zinc-950) 75%, transparent) 45%,
					color-mix(in oklab, var(--color-zinc-950) 15%, transparent) 80%
				),
				linear-gradient(
					to bottom,
					color-mix(in oklab, var(--color-zinc-950) 75%, transparent),
					transparent 22%
				),
				linear-gradient(
					to top,
					color-mix(in oklab, var(--color-zinc-950) 95%, transparent),
					transparent 50%
				);
		}
		.sharp,
		.dark {
			transition: opacity 400ms;
		}
		.away .sharp {
			opacity: 0;
		}
		.away .dark {
			opacity: 0.65;
		}
		/* A tablet: the words take almost all its width. */
		@media (width < 80rem) {
			.page::after {
				content: '';
				position: absolute;
				inset: 0;
				background: color-mix(in oklab, var(--color-zinc-950) 45%, transparent);
			}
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
