<script lang="ts">
	import { enhance } from '$app/forms';
	import MediaIcon from 'comun/components/MediaIcon.svelte';
	import { formatRemaining } from 'comun/format.ts';
	import { music } from 'comun/music-player.svelte.ts';
	import { thumbUrl } from 'comun/thumb.svelte.ts';
	import { backdropUrl } from '#lib/backdrop.svelte.ts';
	import { episodeLabel } from '#lib/episode-label.ts';

	/**
	 * The top of the TV view's home: the episode watched last, big, over its series' backdrop. OK
	 * goes on with it in the living room, as its card in «Seguir viendo» did; the remote starts here.
	 */
	let {
		ep
	}: {
		ep: {
			id: number;
			seriesId: number;
			seriesTitle: string;
			season: number;
			number: number;
			title: string;
			positionSec: number;
			durationSec: number | null;
		};
	} = $props();

	/** No backdrop yet (the series' is made on first asking, and may fail): the episode's frame. */
	let failed = $state(false);
	const src = $derived(failed ? thumbUrl(ep.id) : backdropUrl('serie', ep.seriesId));
	const left = $derived(ep.durationSec ? ep.durationSec - ep.positionSec : null);

	/** A second OK while the first is on its way is left out, as in TvEpisode. */
	let sending = false;
</script>

<form
	method="post"
	action="?/episode"
	class="mb-12"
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
	<input type="hidden" name="id" value={ep.id} />
	<button
		data-focus
		class="group relative block h-[30rem] w-full overflow-hidden rounded-3xl bg-zinc-900 text-left shadow-2xl transition-transform duration-200 focus-visible:scale-[1.01]"
	>
		<img
			{src}
			alt=""
			onerror={() => (failed = true)}
			class="absolute inset-0 h-full w-full object-cover"
		/>
		<!-- Dark on the left and at the bottom, where the words go. -->
		<span
			class="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/75 to-transparent"
			aria-hidden="true"
		></span>
		<span
			class="absolute inset-0 bg-gradient-to-t from-zinc-950/90 via-transparent to-transparent"
			aria-hidden="true"
		></span>
		<span class="relative flex h-full max-w-4xl flex-col justify-end p-14">
			<span class="text-xl font-semibold tracking-widest text-amber-400 uppercase"
				>Seguir viendo</span
			>
			<span
				class="mt-3 line-clamp-2 text-6xl leading-tight font-bold tracking-tight text-white drop-shadow-lg"
				>{ep.seriesTitle}</span
			>
			<span class="mt-3 block truncate text-3xl text-zinc-200">{episodeLabel(ep)}</span>
			<span class="mt-10 flex items-center gap-8">
				<span
					class="flex items-center gap-3 rounded-xl bg-white/90 px-9 py-4 text-2xl font-semibold text-zinc-950 transition-colors duration-200 group-focus-visible:bg-white"
				>
					<MediaIcon name="play" class="h-7 w-7" />
					Seguir
				</span>
				{#if left !== null && ep.durationSec}
					<span class="flex items-center gap-4 text-xl text-zinc-300">
						<span class="block h-1.5 w-56 overflow-hidden rounded-full bg-white/20">
							<span
								class="block h-full rounded-full bg-amber-400"
								style:width="{(ep.positionSec / ep.durationSec) * 100}%"
							></span>
						</span>
						Quedan {formatRemaining(left)}
					</span>
				{/if}
			</span>
		</span>
	</button>
</form>
