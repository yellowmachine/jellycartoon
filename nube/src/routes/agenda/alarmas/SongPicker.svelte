<script lang="ts">
	import MiniSearch from 'minisearch';
	import { fold } from 'comun/music.ts';
	import { songMusic, type AlarmMusic, type AlarmSong } from 'comun/alarms.ts';

	/**
	 * A song of the house's for an alarm (#703): searched as you type by title, artist and album
	 * (MiniSearch, as Música's), from the house's songs asked once, when it opens. Those of the house
	 * that plays where it sounds (`place`): the music house's in its satellites' rooms (#762), so a
	 * song of the other house is dropped when the place changes.
	 */
	let {
		music = $bindable(),
		place,
		class: field
	}: { music: AlarmMusic | null; place: string; class: string } = $props();

	const SHOWN = 8;

	let songs = $state<AlarmSong[] | null>(null);
	/** Whose they are: the music house's, or the house's (null). */
	let house = $state<'musica' | null>(null);
	let problem = $state<string | null>(null);
	let query = $state('');

	$effect(() => {
		let gone = false;
		songs = null;
		problem = null;
		fetch(`/api/music/canciones?lugar=${encodeURIComponent(place)}`)
			.then(async (res) => {
				if (!res.ok) throw new Error();
				const got: { house: 'musica' | null; songs: AlarmSong[] } = await res.json();
				if (gone) return;
				songs = got.songs;
				house = got.house;
				// Picked from the other house: its numbers are not this one's.
				if (music && (music.house ?? null) !== got.house) music = null;
			})
			.catch(() => {
				if (!gone) problem = 'No se llega a la música de casa ahora.';
			});
		return () => (gone = true);
	});

	const index = $derived.by(() => {
		if (!songs) return null;
		const ms = new MiniSearch<AlarmSong>({
			fields: ['title', 'artist', 'album'],
			storeFields: ['id'],
			processTerm: fold,
			searchOptions: { prefix: true, fuzzy: 0.2, boost: { title: 2 }, combineWith: 'AND' }
		});
		ms.addAll(songs);
		return ms;
	});

	const found = $derived.by(() => {
		if (!index || !songs || query.trim().length < 2) return [];
		const byId = new Map(songs.map((s) => [s.id, s]));
		return index
			.search(query)
			.slice(0, SHOWN)
			.map((r) => byId.get(r.id as number)!)
			.filter(Boolean);
	});

	function pick(s: AlarmSong) {
		music = house ? { ...songMusic(s), house } : songMusic(s);
		query = '';
	}
</script>

{#if music}
	<p class="flex items-center gap-2 text-sm">
		<span class="min-w-0 flex-1 truncate">🎵 {music.title}, y después su disco</span>
		<button
			type="button"
			class="rounded-md bg-zinc-800 px-3 py-1.5 text-sm hover:bg-zinc-700"
			onclick={() => (music = null)}>Cambiar</button
		>
	</p>
{:else if problem}
	<p class="text-sm text-red-400">{problem}</p>
{:else}
	<label class="flex flex-col gap-1 text-xs text-zinc-400">
		Canción
		<input
			type="search"
			bind:value={query}
			class={field}
			placeholder={songs ? 'Título, artista o disco' : 'Cargando la música de casa…'}
			disabled={!songs}
			autocomplete="off"
		/>
	</label>
	{#if found.length}
		<ul class="mt-1 divide-y divide-zinc-800 rounded-md border border-zinc-700">
			{#each found as s (s.id)}
				<li>
					<button
						type="button"
						class="block w-full px-3 py-2 text-left hover:bg-zinc-800"
						onclick={() => pick(s)}
					>
						<span class="block truncate text-sm">{s.title}</span>
						<span class="block truncate text-xs text-zinc-400">{s.artist} · {s.album}</span>
					</button>
				</li>
			{/each}
		</ul>
	{:else if songs && query.trim().length >= 2}
		<p class="mt-1 text-xs text-zinc-400">Ninguna canción de casa con eso.</p>
	{/if}
{/if}
