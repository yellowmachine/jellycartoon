<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import UploadItems from 'comun/components/UploadItems.svelte';
	import UploadPicker from 'comun/components/UploadPicker.svelte';
	import { UploadList } from 'comun/upload-list.svelte.ts';
	import { cleanRelative } from 'comun/upload-names.ts';
	import { ownFolderUrl } from '#lib/own-music.ts';
	import { uploadable } from '#lib/own-music-files.ts';
	import type { PageProps } from './$types';

	/**
	 * Música → Subir (#786): files or whole folders into the family's own bucket, from anywhere, as
	 * the house's Subir. A new folder is only a name: in S3 it is there when something is in it.
	 */
	let { data, form }: PageProps = $props();

	let folder = $state('');
	let newFolder = $state('');
	/** Left out of what was chosen: neither music nor its folder's cover. */
	let skipped = $state(0);
	/** A page closed in the middle before: its files, chosen again, go on. */
	let leftHalfway = $state(false);
	/** Where it goes, set when it starts: what is written later is for the next. */
	let target = $state('');
	/** The folder it went into, for «Ver en Carpetas». */
	let uploadedTo = $state('');
	let checking = $state(false);

	const list = new UploadList({
		endpoint: () => data.endpoint,
		metadata: (item) => ({ path: item.path, folder: target }),
		prefix: 'tu-musica',
		notThese: 'No es música',
		notWritable: 'Las claves del almacenamiento no dejan escribir',
		atOnce: 3
	});

	function add(chosen: { file: File; path: string }[]) {
		if (list.finished) reset();
		const music = uploadable(chosen);
		skipped += chosen.length - music.length;
		list.add(music);
	}

	function start() {
		target = [folder, cleanRelative(newFolder)].filter(Boolean).join('/');
		const first = list.items[0]?.path ?? '';
		// A folder chosen: into it; loose files: the folder they went into.
		const top = first.includes('/') ? first.slice(0, first.indexOf('/')) : '';
		uploadedTo = [target, top].filter(Boolean).join('/');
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
	<title>Subir música · Seilide</title>
</svelte:head>

{#if !data.canWrite}
	<div class="rounded-lg border border-amber-500/40 bg-zinc-900 p-4 text-sm">
		<p class="mb-2 font-semibold text-amber-400">
			Las claves de vuestro almacenamiento solo pueden leer
		</p>
		<p class="text-zinc-300">
			Sirven para escuchar la música de <span class="break-words">{data.label}</span>, pero para
			subir hacen falta unas que también puedan escribir. {#if !data.admin}Las cambia quien
				administra la familia.{/if}
		</p>
		<ol class="mt-3 list-decimal space-y-1 pl-5 text-zinc-300">
			<li>
				En Cloudflare, en <strong>R2 → API → Manage API tokens</strong>, crea una clave con el
				permiso <strong>Object Read &amp; Write</strong>, limitada a ese bucket. En otro proveedor,
				unas claves que puedan leer, escribir y borrar en él.
			</li>
			<li>
				{#if data.admin}
					Ponlas en <a
						href="/ajustes?seccion=conexiones#tu-musica"
						class="text-amber-400 hover:underline">Ajustes → Conexiones → Tu música</a
					>, en «Cambiar», con el mismo bucket y la misma carpeta.
				{:else}
					Se ponen en Ajustes → Conexiones → Tu música, en «Cambiar».
				{/if}
			</li>
		</ol>
		<form
			method="post"
			class="mt-4 flex flex-wrap items-center gap-3"
			use:enhance={() => {
				checking = true;
				return async ({ update }) => {
					await update();
					checking = false;
				};
			}}
		>
			<button
				class="rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700 disabled:opacity-50"
				disabled={checking}>{checking ? 'Comprobando…' : 'Comprobar otra vez'}</button
			>
			<span class="text-zinc-500">Si has dado permiso para escribir a las claves de ahora.</span>
		</form>
		{#if form?.problem}<p class="mt-3 text-red-400">{form.problem}</p>{/if}
	</div>
{:else}
	<UploadPicker
		label="Subir música"
		accept="audio/*,.flac,.opus,.ogg,.oga,.m4a,.mp3,.wma,image/jpeg,image/png,image/webp"
		onadd={add}
	>
		<div class="mb-4 flex flex-wrap items-end gap-3">
			<label class="flex max-w-full min-w-0 flex-col gap-1 text-sm text-zinc-400">
				Subir a
				<select
					bind:value={folder}
					disabled={list.busy}
					class="max-w-full rounded-md border-zinc-700 bg-zinc-900 text-white"
				>
					<option value="">Tu música</option>
					{#each data.folders as f (f)}
						<option value={f}>{f}</option>
					{/each}
				</select>
			</label>
			<label class="flex w-full min-w-0 flex-col gap-1 text-sm text-zinc-400 sm:w-64">
				Dentro, en una carpeta nueva
				<input
					bind:value={newFolder}
					disabled={list.busy}
					placeholder="Nombre (opcional)"
					class="w-full min-w-0 rounded-md border-zinc-700 bg-zinc-900 text-white"
				/>
			</label>
		</div>
	</UploadPicker>
	<p class="mt-3 text-xs text-zinc-500">
		FLAC, MP3, M4A, Opus, OGG, WAV o WMA, y la portada de cada carpeta. Va a vuestro almacenamiento, {data.label}.
		Los discos salen en Álbumes por sus etiquetas. Solo música que tengáis derecho a guardar, y para
		la familia.
	</p>
	{#if leftHalfway && !list.items.length}
		<p class="mt-3 text-sm text-amber-400">
			Quedó una subida a medias: elige otra vez los mismos archivos y en la misma carpeta, y seguirá
			por donde iba.
		</p>
	{/if}

	{#if list.items.length || skipped}
		<UploadItems
			{list}
			left={skipped ? `${skipped} sin subir porque no son música ni su portada` : undefined}
			onstart={start}
			onreset={reset}
		>
			{#snippet doneText()}Hecho. Lo nuevo aparece en Música en un minuto, más si es mucho.{/snippet}
			{#snippet doneLink()}
				<a
					href={ownFolderUrl(uploadedTo)}
					class="rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400"
					>Ver en Carpetas</a
				>
			{/snippet}
		</UploadItems>
	{/if}
{/if}
