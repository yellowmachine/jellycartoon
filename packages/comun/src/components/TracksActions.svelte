<!--
@component
What can be done with an album's songs, or with all of an artist's: played, shuffled, queued, or
added to a list.
-->
<script lang="ts" module>
	import type { MusicTrack } from '../music.ts';

	export interface TracksActionsProps {
		/** All of them, in order. */
		tracks: MusicTrack[];
		/** On Snapcast (the whole house) instead of this browser. */
		toSnapcast?: boolean;
		/** Unique on the page, for the lists' menu. */
		key: string;
		/** The lists offered; null, no «Añadir a una lista». */
		playlists: { id: number; name: string }[] | null;
		/** Where the lists are (AddToPlaylist's `endpoint`). */
		listEndpoint?: string;
	}
</script>

<script lang="ts">
	import { mixed } from '../music.ts';
	import { musicTarget } from '../music-target.svelte.ts';
	import AddToPlaylist from './AddToPlaylist.svelte';
	import AddToQueue from './AddToQueue.svelte';
	import MediaIcon from './MediaIcon.svelte';

	let { tracks, toSnapcast = false, key, playlists, listEndpoint }: TracksActionsProps = $props();
</script>

<div class="flex flex-wrap gap-2">
	<button
		class="rounded-md bg-amber-500 px-3 py-1.5 text-sm font-medium text-zinc-950 hover:bg-amber-400"
		onclick={() => musicTarget.play(tracks, 0, toSnapcast)}
		><MediaIcon name="play" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Reproducir</button
	>
	<!-- Shuffled once, then played in that order (comun/music.ts, `mixed`): here or on Snapcast. -->
	<button
		class="rounded-md border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800"
		onclick={() => musicTarget.play(mixed(tracks), 0, toSnapcast)}
		><MediaIcon name="shuffle" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Mezclar y reproducir</button
	>
	<AddToQueue {tracks} {toSnapcast} />
	{#if playlists}<AddToPlaylist
			trackIds={tracks.map((t) => t.id)}
			{key}
			{playlists}
			endpoint={listEndpoint}
			text="+ Añadir a una lista"
		/>{/if}
</div>
