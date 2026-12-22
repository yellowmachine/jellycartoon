<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import { formatBytes } from 'comun/format.ts';
	import UploadItems from 'comun/components/UploadItems.svelte';
	import UploadPicker from 'comun/components/UploadPicker.svelte';
	import { isAudioName } from '#lib/music-files.ts';
	import { UploadList } from 'comun/upload-list.svelte.ts';
	import type { PageProps } from './$types';

	/** Música → Subir (#776): files or whole folders from the browser, at home. */

	let { data, form }: PageProps = $props();

	let folder = $state('');
	/** Left out of what was chosen: not music (covers, .txt, .cue). */
	let skipped = $state(0);
	let newFolder = $state('');
	/** A page closed in the middle before: its files, chosen again, go on. */
	let leftHalfway = $state(false);
	/** The folder it went into, for «Ver en Carpetas». */
	let uploadedTo = $state('');

	const list = new UploadList({
		endpoint: () => data.endpoint,
		metadata: (item) => ({ path: item.path, folder }),
		prefix: 'subir',
		notThese: 'No es música',
		notWritable: 'No se puede escribir en la carpeta de música',
		atOnce: 3
	});

	function add(chosen: { file: File; path: string }[]) {
		if (list.finished) reset();
		const music = chosen.filter(({ file }) => isAudioName(file.name));
		skipped += chosen.length - music.length;
		list.add(music);
	}

	function start() {
		const first = list.items[0]?.path ?? '';
		// A folder chosen: into it; loose files: the folder they went into.
		const top = first.includes('/') ? first.slice(0, first.indexOf('/')) : '';
		uploadedTo = [data.base, folder, top].filter(Boolean).join('/');
		list.start();
	}

	function reset() {
		list.reset();
		skipped = 0;
		uploadedTo = '';
	}

	onMount(() => {
		leftHalfway = list.leftHalfway();
	});
</script>

<svelte:head>
	<title>Subir música · JellyCartoon</title>
</svelte:head>

{#if data.base === null}
	<div class="rounded-lg border border-amber-500/40 bg-zinc-900 p-4 text-sm">
		<p class="mb-2 font-semibold text-amber-400">No se puede escribir en la carpeta de música</p>
		<p class="text-zinc-300">
			En el ordenador de la casa, comprueba que esa carpeta es de tu usuario, descarga el
			<code>compose.prod.yaml</code> nuevo y vuelve a arrancar la app:
		</p>
		<pre
			class="mt-2 overflow-x-auto rounded bg-zinc-950 p-2 text-xs">docker compose -f compose.prod.yaml up -d</pre>
	</div>
{:else}
	<UploadPicker label="Subir música" accept="audio/*,.flac,.opus,.mp3" onadd={add}>
		<div class="mb-4 flex flex-wrap items-end gap-3">
			<label class="flex max-w-full min-w-0 flex-col gap-1 text-sm text-zinc-400">
				Subir a
				<select
					bind:value={folder}
					disabled={list.busy}
					class="max-w-full rounded-md border-zinc-700 bg-zinc-900 text-white"
				>
					<option value="">{data.base || 'Música'}</option>
					{#each data.folders as f (f)}
						<option value={f}>{data.base ? `${data.base}/${f}` : f}</option>
					{/each}
				</select>
			</label>
			<form
				method="post"
				action="?/folder"
				class="flex w-full items-end gap-2 sm:w-auto"
				use:enhance={() =>
					async ({ result, update }) => {
						if (result.type === 'success' && typeof result.data?.made === 'string') {
							await invalidate('musica:subir');
							folder = result.data.made;
							newFolder = '';
						}
						await update({ reset: false, invalidateAll: false });
					}}
			>
				<input type="hidden" name="parent" value={folder} />
				<label class="flex min-w-0 flex-1 flex-col gap-1 text-sm text-zinc-400">
					Carpeta nueva dentro
					<input
						name="name"
						bind:value={newFolder}
						placeholder="Nombre"
						class="w-full min-w-0 rounded-md border-zinc-700 bg-zinc-900 text-white"
					/>
				</label>
				<button
					class="shrink-0 rounded-md bg-zinc-800 px-4 py-2 whitespace-nowrap hover:bg-zinc-700 disabled:opacity-50"
					disabled={!newFolder.trim()}>Crear carpeta</button
				>
			</form>
		</div>
		{#if form?.problem}<p class="mb-3 text-sm text-red-400">{form.problem}</p>{/if}
	</UploadPicker>
	<p class="mt-3 text-xs text-zinc-500">
		FLAC, Opus o MP3. Los discos salen en Álbumes por sus etiquetas; lo que no las tiene, en
		Carpetas. Caben {formatBytes(data.room)}.
	</p>
	{#if data.base}
		<p class="mt-2 text-xs text-zinc-500">
			En esta casa solo se puede subir a {data.base}. Para subir a cualquier carpeta, descarga en su
			ordenador el <code>compose.prod.yaml</code> nuevo y haz
			<code>docker compose -f compose.prod.yaml up -d</code>.
		</p>
	{/if}
	{#if leftHalfway && !list.items.length}
		<p class="mt-3 text-sm text-amber-400">
			Quedó una subida a medias: elige otra vez los mismos archivos y en la misma carpeta, y seguirá
			por donde iba.
		</p>
	{/if}

	{#if list.items.length || skipped}
		<UploadItems
			{list}
			room={data.room}
			left={skipped ? `${skipped} sin subir porque no son música` : undefined}
			onstart={start}
			onreset={reset}
		>
			{#snippet doneText()}Hecho. Los discos nuevos aparecen en Música en unos segundos.{/snippet}
			{#snippet doneLink()}
				<a
					href="/musica/carpetas?ruta={encodeURIComponent(uploadedTo)}"
					class="rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400"
					>Ver en Carpetas</a
				>
			{/snippet}
		</UploadItems>
	{/if}
{/if}
