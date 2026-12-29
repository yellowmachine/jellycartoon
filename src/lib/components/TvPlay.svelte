<script lang="ts" module>
	export interface TvPlayProps {
		/** The episode, or the film, to play. */
		id: number;
		label: string;
		/** The page's action that plays it. */
		action?: string;
		/** The page's first choice: filled, and where the remote starts. */
		main?: boolean;
		/** From the beginning, not from where it was left. */
		fromStart?: boolean;
		/** The remote's Menú key on it, as in TvEpisode. */
		onmenu?: (opener: HTMLElement) => void;
	}
</script>

<script lang="ts">
	import { enhance } from '$app/forms';
	import MediaIcon from 'comun/components/MediaIcon.svelte';
	import { music } from 'comun/music-player.svelte.ts';

	/** A button of a series' or a film's page in the TV view, that plays it in the living room. */
	let {
		id,
		label,
		action = '?/episode',
		main = false,
		fromStart = false,
		onmenu
	}: TvPlayProps = $props();

	/** A second OK while the first is on its way is left out, as in TvEpisode. */
	let sending = false;
</script>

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
	{#if fromStart}
		<input type="hidden" name="from" value="start" />
	{/if}
	<button
		data-focus={main ? true : undefined}
		class={[
			'flex items-center gap-3 rounded-full px-9 py-4 text-2xl font-semibold transition-transform duration-200 focus-visible:scale-105',
			main ? 'bg-white text-zinc-950' : 'bg-zinc-800/80 text-zinc-100'
		]}
		oncontextmenu={onmenu &&
			((e) => {
				e.preventDefault();
				onmenu(e.currentTarget);
			})}
	>
		{#if main}<MediaIcon name="play" class="h-7 w-7" />{/if}
		{label}
	</button>
</form>
