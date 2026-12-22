<script lang="ts">
	import { enhance } from '$app/forms';
	import MusicFolderView from 'comun/components/MusicFolderView.svelte';
	import MusicTargetSwitch from '#lib/components/MusicTargetSwitch.svelte';
	import { musicTarget } from 'comun/music-target.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	/** Only where Snapcast is set up; elsewhere, always this device. */
	const toSnapcast = $derived(Boolean(data.snapcast) && musicTarget.value === 'snapcast');

	/**
	 * What was uploaded (#776): the folder renamed or deleted, an audio deleted. Asked once on the
	 * page, saying what goes; deleted at once, no bin (the space is freed then and there).
	 */
	let renaming = $state(false);
	let askingFolder = $state(false);
	let askingTrack = $state<number | null>(null);
	let sending = $state(false);

	/** Everything inside, its folders' too: what «Borrar» takes with it. */
	const audiosInside = $derived(
		data.folder.tracks.length + data.folder.folders.reduce((sum, f) => sum + f.tracks, 0)
	);

	// Another folder: nothing left open from this one.
	$effect(() => {
		void data.folder.path;
		renaming = askingFolder = false;
		askingTrack = null;
	});

	const sent = () => {
		sending = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			sending = false;
		};
	};
	const small = 'rounded-md border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800';
	const danger =
		'rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-500';
</script>

<svelte:head>
	<title>{data.folder.path ? data.folder.name : 'Carpetas'} · JellyCartoon</title>
</svelte:head>

<MusicFolderView folder={data.folder} playlists={data.playlists} {toSnapcast}>
	{#snippet extra()}
		{#if data.snapcast}<MusicTargetSwitch />{/if}
	{/snippet}
	{#snippet manage()}
		{#if data.changeFolder}
			<div class="-mt-2 mb-5 flex flex-wrap items-center gap-2">
				{#if renaming}
					<form
						method="post"
						action="?/rename"
						class="flex w-full flex-wrap items-center gap-2 sm:w-auto"
						use:enhance={sent}
					>
						<input type="hidden" name="path" value={data.folder.path} />
						<input
							name="name"
							value={data.folder.name}
							aria-label="Nombre nuevo"
							class="min-w-0 flex-1 rounded-md border-zinc-700 bg-zinc-900 py-1.5 text-sm text-white"
						/>
						<button
							class="rounded-md bg-amber-500 px-3 py-1.5 text-sm font-medium text-zinc-950 hover:bg-amber-400"
							disabled={sending}>Guardar</button
						>
						<button type="button" class={small} onclick={() => (renaming = false)}>No</button>
					</form>
				{:else if askingFolder}
					<form
						method="post"
						action="?/deleteFolder"
						class="flex flex-wrap items-center gap-2"
						use:enhance={sent}
					>
						<input type="hidden" name="path" value={data.folder.path} />
						<span class="text-sm"
							>¿Borrar «{data.folder.name}» y todo lo que tiene ({audiosInside}
							{audiosInside === 1 ? 'audio' : 'audios'})? No se puede deshacer.</span
						>
						<button class={danger} disabled={sending}>Borrar</button>
						<button type="button" class={small} onclick={() => (askingFolder = false)}>No</button>
					</form>
				{:else}
					<button class={small} onclick={() => (renaming = true)}>Renombrar</button>
					<button class={small} onclick={() => (askingFolder = true)}>Borrar carpeta</button>
				{/if}
			</div>
		{/if}
		{#if form?.problem}<p class="-mt-2 mb-4 text-sm text-red-400">{form.problem}</p>{/if}
	{/snippet}
	{#snippet trackActions(t)}
		{#if data.changeTracks.includes(t.id)}
			{#if askingTrack === t.id}
				<form
					method="post"
					action="?/deleteTrack"
					class="flex shrink-0 items-center gap-1 pl-2"
					use:enhance={sent}
				>
					<input type="hidden" name="id" value={t.id} />
					<button
						class="rounded bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-500"
						disabled={sending}>Borrar</button
					>
					<button
						type="button"
						class="rounded px-2 py-1 text-xs text-zinc-400 hover:text-white"
						onclick={() => (askingTrack = null)}>No</button
					>
				</form>
			{:else}
				<button
					class="shrink-0 px-2 py-1 text-xs text-zinc-500 hover:text-red-400"
					aria-label="Borrar {t.title}"
					onclick={() => (askingTrack = t.id)}>Borrar</button
				>
			{/if}
		{/if}
	{/snippet}
</MusicFolderView>

{#if !data.folder.folders.length && !data.folder.tracks.length}
	<p class="text-sm text-zinc-400">
		No hay música todavía.{#if !data.kid}{' '}
			Puedes subirla desde
			<a href="/musica/subir" class="text-amber-400 hover:underline">Subir</a>.{/if}
	</p>
{/if}
