<script lang="ts">
	import type { Snippet } from 'svelte';

	/** Files or whole folders chosen, or dropped on it, for an UploadList (upload-list.svelte.ts). */
	let {
		label,
		accept,
		disabled = false,
		onadd,
		children
	}: {
		label: string;
		accept: string;
		/** No more for now. */
		disabled?: boolean;
		onadd: (list: { file: File; path: string }[]) => void;
		/** Inside it too, above the buttons: where they go. */
		children?: Snippet;
	} = $props();

	let dragging = $state(false);

	// As a file browser shows them: «01» before «02», whatever order the browser gave.
	const add = (list: { file: File; path: string }[]) =>
		onadd(list.toSorted((a, b) => a.path.localeCompare(b.path, 'es', { numeric: true })));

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
		if (disabled) return;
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
</script>

<div
	role="region"
	aria-label={label}
	class={[
		'rounded-lg outline-offset-8 transition-colors',
		dragging && 'bg-amber-500/5 outline-2 outline-amber-500 outline-dashed'
	]}
	ondragover={(e) => {
		e.preventDefault();
		dragging = !disabled;
	}}
	ondragleave={() => (dragging = false)}
	ondrop={fromDrop}
>
	{@render children?.()}
	<div class={['flex flex-wrap items-center gap-2', disabled && 'hidden']}>
		<label class="cursor-pointer rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700">
			Subir archivos
			<input type="file" multiple {accept} class="hidden" onchange={fromInput} />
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
</div>
