<script lang="ts">
	import { enhance } from '$app/forms';
	import { music } from 'comun/music-player.svelte.ts';
	import { thumbUrl } from 'comun/thumb.svelte.ts';
	import EpisodePreview from './EpisodePreview.svelte';
	import TvPoster from './TvPoster.svelte';

	/**
	 * An episode on the TV view: OK plays it in the living room; the remote's Menú (a right click),
	 * `onmenu`, its options.
	 */
	let {
		id,
		heading,
		detail,
		positionSec = null,
		durationSec = null,
		completed = false,
		action = '?/episode',
		onmenu
	}: {
		id: number;
		heading: string;
		detail: string;
		positionSec?: number | null;
		durationSec?: number | null;
		completed?: boolean | null;
		action?: string;
		/** The remote's Menú key on it: `contextmenu`, what Chromium sends for that key. */
		onmenu?: (opener: HTMLElement) => void;
	} = $props();

	/**
	 * A second OK while the first is on its way is left out. Not disabled: the button would lose the
	 * focus, and the remote with it.
	 */
	let sending = false;
</script>

<!-- The radio, if it is on, stops: the episode is what is watched now. -->
<form
	method="post"
	{action}
	use:enhance={({ cancel }) => {
		if (sending) return cancel();
		sending = true;
		music.stop();
		return async ({ update }) => {
			await update();
			sending = false;
		};
	}}
>
	<input type="hidden" name="id" value={id} />
	<button
		class="tv-card"
		oncontextmenu={onmenu &&
			((e) => {
				e.preventDefault();
				onmenu(e.currentTarget);
			})}
	>
		<TvPoster
			src={thumbUrl(id)}
			{heading}
			{detail}
			badge={completed ? 'Visto' : null}
			progress={positionSec ? positionSec / (durationSec || 1) : null}
		>
			<EpisodePreview {id} {durationSec} />
		</TvPoster>
	</button>
</form>
