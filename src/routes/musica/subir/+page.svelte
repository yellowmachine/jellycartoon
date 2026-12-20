<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import { Upload, type DetailedError } from 'tus-js-client';
	import { formatBytes, formatRemaining } from 'comun/format.ts';
	import { isAudioName } from '#lib/music-files.ts';
	import type { PageProps } from './$types';

	/**
	 * Música → Subir (#776): files or whole folders into Subidas/, from the browser, at home. Like
	 * Cloudflare R2's: the whole list first, each file with its progress, the total above, cancel
	 * all or one. With tus (upload.ts): in pieces, a cut one goes on from where it was, even after
	 * closing the page (the same files chosen again).
	 */

	let { data, form }: PageProps = $props();

	type Status = 'cola' | 'subiendo' | 'hecho' | 'ya' | 'error';
	interface Item {
		id: number;
		/** Inside the folder chosen: `Queen/A Night at the Opera/01.flac`, or just its name. */
		path: string;
		size: number;
		sent: number;
		status: Status;
		problem?: string;
	}

	/** Pieces under the server's BODY_SIZE_LIMIT (10 MB, Dockerfile). */
	const CHUNK = 8 * 1024 * 1024;
	/** At once: on the home network more is not faster, and the list moves in order. */
	const AT_ONCE = 3;

	let folder = $state('');
	let items = $state<Item[]>([]);
	/** Left out of what was chosen: not music (covers, .txt, .cue). */
	let skipped = $state(0);
	let started = $state(false);
	let dragging = $state(false);
	let newFolder = $state('');
	/** A page closed in the middle before: its files, chosen again, go on. */
	let leftHalfway = $state(false);
	/** The folder it went into, for «Ver en Carpetas». */
	let uploadedTo = $state('');
	let startedAt = 0;

	// Outside the state: the files and their uploads are not shown, only what they say.
	const files = new Map<number, File>();
	const uploads = new Map<number, Upload>();
	let nextId = 1;

	const total = $derived(items.reduce((sum, i) => sum + i.size, 0));
	const sent = $derived(items.reduce((sum, i) => sum + (i.status === 'ya' ? i.size : i.sent), 0));
	const done = $derived(items.filter((i) => i.status === 'hecho' || i.status === 'ya').length);
	const failed = $derived(items.filter((i) => i.status === 'error').length);
	const busy = $derived(items.some((i) => i.status === 'subiendo' || i.status === 'cola'));
	const fits = $derived(total <= data.room);
	const finished = $derived(started && items.length > 0 && !busy);
	const remaining = $derived.by(() => {
		const seconds = (Date.now() - startedAt) / 1000;
		if (!started || !busy || sent < CHUNK || seconds < 5) return null;
		return ((total - sent) / sent) * seconds;
	});

	function add(list: { file: File; path: string }[]) {
		if (started && !busy) reset();
		// As a file browser shows them: «01» before «02», whatever order the browser gave.
		const sorted = list.toSorted((a, b) => a.path.localeCompare(b.path, 'es', { numeric: true }));
		for (const { file, path } of sorted) {
			if (!isAudioName(file.name)) {
				skipped++;
				continue;
			}
			// The same one chosen twice: once.
			if (items.some((i) => i.path === path && i.size === file.size)) continue;
			const id = nextId++;
			files.set(id, file);
			items.push({ id, path, size: file.size, sent: 0, status: 'cola' });
		}
		if (started) pump();
	}

	function fromInput(e: Event & { currentTarget: HTMLInputElement }) {
		const chosen = [...(e.currentTarget.files ?? [])];
		e.currentTarget.value = '';
		// From «Elegir carpeta», the folder's own name first: `Queen/…`.
		add(chosen.map((file) => ({ file, path: file.webkitRelativePath || file.name })));
	}

	/** Dropped on the page: files, and folders with everything inside (the File System entries). */
	async function fromDrop(e: DragEvent) {
		e.preventDefault();
		dragging = false;
		const entries = [...(e.dataTransfer?.items ?? [])]
			.map((item) => item.webkitGetAsEntry())
			.filter((entry): entry is FileSystemEntry => entry !== null);
		const found: { file: File; path: string }[] = [];
		async function walk(entry: FileSystemEntry, prefix: string) {
			if (entry.isFile) {
				const file = await new Promise<File>((ok, ko) =>
					(entry as FileSystemFileEntry).file(ok, ko)
				);
				found.push({ file, path: prefix + entry.name });
			} else if (entry.isDirectory) {
				const reader = (entry as FileSystemDirectoryEntry).createReader();
				// Read in batches until an empty one (Chromium gives 100 at a time).
				for (;;) {
					const batch = await new Promise<FileSystemEntry[]>((ok, ko) =>
						reader.readEntries(ok, ko)
					);
					if (!batch.length) break;
					for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
				}
			}
		}
		for (const entry of entries) await walk(entry, '');
		add(found);
	}

	function start() {
		started = true;
		startedAt = Date.now();
		const first = items[0]?.path ?? '';
		// A folder chosen: into it; loose files: the folder they went into.
		const top = first.includes('/') ? first.slice(0, first.indexOf('/')) : '';
		uploadedTo = ['Subidas', folder, top].filter(Boolean).join('/');
		pump();
	}

	/** As many going as AT_ONCE, in the list's order. */
	function pump() {
		let going = items.filter((i) => i.status === 'subiendo').length;
		for (const item of items) {
			if (going >= AT_ONCE) return;
			if (item.status !== 'cola') continue;
			going++;
			void send(item);
		}
	}

	async function send(item: Item) {
		const file = files.get(item.id);
		if (!file) return;
		item.status = 'subiendo';
		item.problem = undefined;
		const into = folder;
		const upload = new Upload(file, {
			endpoint: data.endpoint,
			chunkSize: CHUNK,
			retryDelays: [0, 1000, 3000, 5000, 10000],
			metadata: { filename: file.name, filetype: file.type, path: item.path, folder: into },
			// Where it goes too: the same file into another folder is another upload.
			fingerprint: async () => ['subir', into, item.path, file.size, file.lastModified].join('|'),
			removeFingerprintOnSuccess: true,
			onProgress: (bytes) => (item.sent = bytes),
			onSuccess: () => {
				item.sent = item.size;
				item.status = 'hecho';
				uploads.delete(item.id);
				pump();
			},
			onError: (error) => {
				uploads.delete(item.id);
				const status = (error as DetailedError).originalResponse?.getStatus();
				if (status === 409) item.status = 'ya';
				else {
					item.status = 'error';
					item.problem =
						status === 507
							? 'No cabe en el disco'
							: status === 415
								? 'No es música'
								: status === 503
									? 'No se puede escribir en Subidas'
									: 'No se pudo subir';
				}
				pump();
			},
			// Refused (it is already there, it does not fit): not again.
			onShouldRetry: (error) => {
				const status = error.originalResponse?.getStatus() ?? 0;
				return status === 0 || (status >= 500 && status !== 503 && status !== 507);
			}
		});
		uploads.set(item.id, upload);
		// Begun before and cut: from where it was.
		const previous = await upload.findPreviousUploads();
		if (previous[0]) upload.resumeFromPreviousUpload(previous[0]);
		upload.start();
	}

	/** Out of the list: stopped if it was going, its pieces deleted from the server. */
	function remove(item: Item) {
		const upload = uploads.get(item.id);
		uploads.delete(item.id);
		if (upload) void upload.abort(true).catch(() => {});
		files.delete(item.id);
		items = items.filter((i) => i.id !== item.id);
		pump();
	}

	function retry(item: Item) {
		item.status = 'cola';
		item.sent = 0;
		pump();
	}

	function cancelAll() {
		for (const item of items.filter((i) => i.status === 'cola' || i.status === 'subiendo'))
			remove(item);
	}

	function reset() {
		cancelAll();
		items = [];
		files.clear();
		skipped = 0;
		started = false;
		uploadedTo = '';
	}

	const statusText: Record<Status, string> = {
		cola: 'En cola',
		subiendo: 'Subiendo',
		hecho: 'Subido',
		ya: 'Ya estaba',
		error: 'Error'
	};
	const percent = (part: number, whole: number) =>
		whole ? Math.min(100, Math.round((part / whole) * 100)) : 0;

	onMount(() => {
		// tus keeps where each upload was going (localStorage, «tus::…»), until it finishes.
		leftHalfway = Object.keys(localStorage).some((k) => k.startsWith('tus::subir|'));
	});
</script>

<svelte:head>
	<title>Subir música · JellyCartoon</title>
</svelte:head>

<!-- Closing in the middle: the browser asks first. -->
<svelte:window
	onbeforeunload={(e) => {
		if (busy && started) e.preventDefault();
	}}
/>

{#if !data.writable}
	<div class="rounded-lg border border-amber-500/40 bg-zinc-900 p-4 text-sm">
		<p class="mb-2 font-semibold text-amber-400">No se puede escribir en la carpeta Subidas</p>
		<p class="text-zinc-300">
			La música se sube a <code>Subidas</code>, dentro de la carpeta de música. En el ordenador de
			la casa, créala con tu usuario y vuelve a arrancar la app:
		</p>
		<pre
			class="mt-2 overflow-x-auto rounded bg-zinc-950 p-2 text-xs">mkdir -p "$HOST_MUSIC_DIR/Subidas"
docker compose -f compose.prod.yaml up -d</pre>
	</div>
{:else}
	<div
		role="region"
		aria-label="Subir música"
		class={[
			'rounded-lg outline-offset-8 transition-colors',
			dragging && 'bg-amber-500/5 outline-2 outline-amber-500 outline-dashed'
		]}
		ondragover={(e) => {
			e.preventDefault();
			dragging = true;
		}}
		ondragleave={() => (dragging = false)}
		ondrop={fromDrop}
	>
		<div class="mb-4 flex flex-wrap items-end gap-3">
			<label class="flex max-w-full min-w-0 flex-col gap-1 text-sm text-zinc-400">
				Subir a
				<select
					bind:value={folder}
					disabled={started && busy}
					class="max-w-full rounded-md border-zinc-700 bg-zinc-900 text-white"
				>
					<option value="">Subidas</option>
					{#each data.folders as f (f)}
						<option value={f}>Subidas/{f}</option>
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

		<div class="flex flex-wrap items-center gap-2">
			<label class="cursor-pointer rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700">
				Subir archivos
				<input
					type="file"
					multiple
					accept="audio/*,.flac,.opus,.mp3"
					class="hidden"
					onchange={fromInput}
				/>
			</label>
			<label
				class="cursor-pointer rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700 pointer-coarse:hidden"
			>
				Elegir carpeta
				<input type="file" webkitdirectory class="hidden" onchange={fromInput} />
			</label>
			<span class="text-sm text-zinc-500 pointer-coarse:hidden"
				>o arrastra aquí archivos y carpetas</span
			>
		</div>
		<p class="mt-3 text-xs text-zinc-500">
			FLAC, Opus o MP3. Los discos salen en Álbumes por sus etiquetas; lo que no las tiene, en
			Carpetas. Caben {formatBytes(data.room)}.
		</p>
		{#if leftHalfway && !items.length}
			<p class="mt-3 text-sm text-amber-400">
				Quedó una subida a medias: elige otra vez los mismos archivos y en la misma carpeta, y
				seguirá por donde iba.
			</p>
		{/if}
	</div>

	{#if items.length || skipped}
		<section class="mt-6">
			<div class="mb-3 flex flex-wrap items-center gap-3">
				<p class="text-sm">
					{#if started}
						<span class="font-semibold">{done} de {items.length}</span> · {formatBytes(sent)} de
						{formatBytes(total)}
						{#if remaining !== null}<span class="text-zinc-400">
								· quedan {formatRemaining(remaining)}</span
							>{/if}
						{#if failed}<span class="text-red-400"> · {failed} con error</span>{/if}
					{:else}
						<span class="font-semibold">{items.length} archivos</span> · {formatBytes(total)}
						{#if !fits}<span class="text-red-400">
								· no caben: quedan {formatBytes(data.room)} libres</span
							>{/if}
					{/if}
					{#if skipped}<span class="text-zinc-500">
							· {skipped} sin subir porque no son música</span
						>{/if}
				</p>
				<div class="ml-auto flex gap-2">
					{#if !started}
						<button class="rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700" onclick={reset}
							>Quitar todo</button
						>
						<button
							class="rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
							disabled={!fits || !items.length}
							onclick={start}>Subir</button
						>
					{:else if busy}
						<button class="rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700" onclick={cancelAll}
							>Cancelar todo</button
						>
					{:else}
						<a
							href="/musica/carpetas?ruta={encodeURIComponent(uploadedTo)}"
							class="rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400"
							>Ver en Carpetas</a
						>
						<button class="rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700" onclick={reset}
							>Subir más</button
						>
					{/if}
				</div>
			</div>
			{#if started}
				<div class="mb-4 h-2 overflow-hidden rounded bg-zinc-800">
					<div
						class="h-full bg-amber-500 transition-[width]"
						style:width="{percent(sent, total)}%"
					></div>
				</div>
			{/if}
			{#if finished && !failed}
				<p class="mb-3 text-sm text-zinc-400">
					Hecho. Los discos nuevos aparecen en Música en unos segundos.
				</p>
			{/if}

			<ul class="divide-y divide-zinc-800 rounded-lg bg-zinc-900">
				{#each items as item (item.id)}
					<li class="flex items-center gap-3 px-3 py-2 text-sm">
						<div class="min-w-0 flex-1">
							<p class="truncate" title={item.path}>{item.path}</p>
							{#if item.status === 'subiendo'}
								<div class="mt-1 h-1 overflow-hidden rounded bg-zinc-800">
									<div
										class="h-full bg-amber-500"
										style:width="{percent(item.sent, item.size)}%"
									></div>
								</div>
							{/if}
						</div>
						<span class="shrink-0 text-xs text-zinc-500">{formatBytes(item.size)}</span>
						<span
							class={[
								'shrink-0 text-right text-xs sm:w-24',
								item.status === 'hecho' && 'text-green-400',
								item.status === 'ya' && 'text-zinc-400',
								item.status === 'error' && 'text-red-400',
								item.status === 'subiendo' && 'text-amber-400',
								item.status === 'cola' && 'text-zinc-500'
							]}
							title={item.problem}
							>{item.status === 'subiendo'
								? `${percent(item.sent, item.size)} %`
								: (item.problem ?? statusText[item.status])}</span
						>
						<div class="shrink-0 text-right sm:w-20">
							{#if item.status === 'error'}
								<button class="text-xs text-amber-400 hover:underline" onclick={() => retry(item)}
									>Reintentar</button
								>
							{:else if item.status === 'cola' || item.status === 'subiendo'}
								<button
									class="text-xs text-zinc-400 hover:text-white"
									aria-label="Quitar {item.path}"
									title={item.status === 'subiendo' ? 'Cancelar' : 'Quitar'}
									onclick={() => remove(item)}>✕</button
								>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
{/if}
