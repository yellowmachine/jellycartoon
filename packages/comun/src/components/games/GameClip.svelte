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

<!-- `muted` as an attribute too: without it the browser does not let it start by itself. -->
<video
	{src}
	muted
	autoplay
	loop
	playsinline
	disablepictureinpicture
	aria-hidden="true"
	tabindex="-1"
	onplaying={() => (playing = true)}
	onerror={() => (playing = false)}
	class={[
		'pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-300',
		fit === 'contain' ? 'bg-black object-contain' : 'object-cover',
		playing ? 'opacity-100' : 'opacity-0'
	]}
></video>
