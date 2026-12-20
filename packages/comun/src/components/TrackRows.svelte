<!--
@component
Tracks from different albums as rows, each one with its cover, artist and album, its length and
its «+» for the playlists; the one playing is marked. Tapping a row plays it.
-->
<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { MusicTrack } from '../music.ts';

	export interface TrackRowsProps {
		/** From different albums: each one with its cover, artist and album. */
		tracks: MusicTrack[];
		/** Unique on the page, for the playlist menus. */
		key: string;
		/** Without them (Seilide's «Tu música», #534), no «+». */
		playlists?: { id: number; name: string }[] | null;
		/** Where their «+» adds (AddToPlaylist's `endpoint`). */
		listEndpoint?: string;
		/** A row tapped: its track and its place in `tracks`. */
		onplay: (track: MusicTrack, index: number) => void;
		/** At the end of each row: jellycartoon's «Borrar» for what was uploaded (#776). */
		actions?: Snippet<[MusicTrack]>;
	}
</script>

<script lang="ts">
	import { formatDuration } from '../format.ts';
	import { music } from '../music-player.svelte.ts';
	import AddToPlaylist from './AddToPlaylist.svelte';
	import AlbumCover from './AlbumCover.svelte';
	import { resumeAt } from '../track-progress.svelte.ts';

	let { tracks, key, playlists, listEndpoint, onplay, actions }: TrackRowsProps = $props();
</script>

<ol class="divide-y divide-zinc-800 rounded-md border border-zinc-800">
	{#each tracks as t, i (t.id)}
		<li class="flex items-center pr-1">
			<button
				class={[
					'flex min-w-0 flex-1 items-center gap-3 p-2 text-left hover:bg-zinc-900',
					music.current?.id === t.id && music.current.src === t.src && 'text-amber-400'
				]}
				onclick={() => onplay(t, i)}
			>
				<AlbumCover
					album={{ id: t.albumId, hasCover: t.hasCover, cover: t.cover }}
					class="w-10 shrink-0 rounded"
				/>
				<span class="min-w-0 flex-1">
					<span class="block truncate text-sm">{t.title}</span>
					<span class="block truncate text-xs text-zinc-400"
						>{[t.artist, t.album].filter(Boolean).join(' · ')}</span
					>
					{#if resumeAt(t)}
						<!-- A long audio without an album, left halfway: it goes on from there. -->
						<span class="block text-xs text-amber-500/80"
							>Vas por {formatDuration(resumeAt(t))}</span
						>
					{/if}
				</span>
				<span class="text-xs text-zinc-500">{formatDuration(t.durationSec)}</span>
			</button>
			{#if playlists}<AddToPlaylist
					trackId={t.id}
					key="{key}-{t.id}"
					{playlists}
					endpoint={listEndpoint}
				/>{/if}
			{@render actions?.(t)}
		</li>
	{/each}
</ol>
