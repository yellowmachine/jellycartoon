<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatBytes } from 'comun/format.ts';

	let { film }: { film: { id: number; title: string; size: number } } = $props();

	let dialog = $state<HTMLDialogElement>();
	let deleting = $state(false);

	export function open() {
		dialog?.showModal();
	}
</script>

<dialog
	bind:this={dialog}
	closedby="any"
	class="m-auto w-lg max-w-[calc(100vw-2rem)] rounded-md border border-zinc-700 bg-zinc-900 p-5 text-sm text-zinc-100 shadow-lg backdrop:bg-zinc-950/70"
>
	<h2 class="mb-3 font-semibold">¿Borrar «{film.title}»?</h2>
	<p class="text-zinc-300">
		Se borra para siempre su archivo ({formatBytes(film.size)}) de la carpeta de Cine: no hay
		papelera. Lo que ya se vio de ella sigue en las estadísticas.
	</p>
	<form
		method="post"
		action="?/remove"
		use:enhance={() => {
			deleting = true;
			return async ({ update }) => {
				dialog?.close();
				await update();
				deleting = false;
			};
		}}
		class="mt-5 flex justify-end gap-2"
	>
		<input type="hidden" name="id" value={film.id} />
		<button
			type="button"
			class="rounded-md px-3 py-1 text-zinc-400 hover:text-white"
			onclick={() => dialog?.close()}>Cancelar</button
		>
		<button
			disabled={deleting}
			class="rounded-md bg-red-600 px-3 py-1 font-medium text-white hover:bg-red-500 disabled:opacity-50"
		>
			{deleting ? 'Borrando…' : 'Borrar para siempre'}
		</button>
	</form>
</dialog>
