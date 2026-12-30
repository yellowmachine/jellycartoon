<!--
@component
A game's few seconds of video (#817), over its picture: without sound, again and again, and only
once it plays; if there is none, nothing. In a box with `relative`.
-->
<script lang="ts" module>
	export interface GameClipProps {
		/** Its address; it may turn out not to be there. */
		src: string;
		/** `contain`, whole, over black; `cover`, filling its box. */
		fit?: 'contain' | 'cover';
	}
</script>

<script lang="ts">
	let { src, fit = 'contain' }: GameClipProps = $props();

	let playing = $state(false);
</script>

<!--
	As an old television: its picture opens from a line of light, and has the tube's lines and dark
	corners. `muted` as an attribute: without it the browser does not let it start by itself.
-->
<span
	class={['pointer-events-none absolute inset-0 overflow-hidden', playing ? 'on' : 'opacity-0']}
	aria-hidden="true"
>
	<video
		{src}
		muted
		autoplay
		loop
		playsinline
		disablepictureinpicture
		tabindex="-1"
		onplaying={() => (playing = true)}
		onerror={() => (playing = false)}
		class={['h-full w-full', fit === 'contain' ? 'bg-black object-contain' : 'object-cover']}
	></video>
	<span class="tube absolute inset-0"></span>
</span>

<style>
	.on {
		animation: on 320ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
	}
	@keyframes on {
		from {
			transform: scale(1, 0.01);
			filter: brightness(6);
		}
		55% {
			transform: scale(1, 1);
			filter: brightness(2);
		}
	}
	.tube {
		background:
			repeating-linear-gradient(to bottom, rgb(0 0 0 / 0.28) 0 1px, transparent 1px 3px),
			radial-gradient(ellipse at center, transparent 60%, rgb(0 0 0 / 0.55));
	}
</style>
