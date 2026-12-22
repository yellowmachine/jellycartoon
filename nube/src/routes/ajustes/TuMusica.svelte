<script lang="ts">
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { field, primary, secondary, section } from '#lib/styles.ts';
	import type { ActionData, PageData } from './$types';

	/**
	 * «Tu música» (#534): the bucket (S3, R2, Backblaze…) where the family keeps its music, for
	 * Música (with the house, as each one chooses: music-source.ts). It can be the same as the files' (Espacio), with another folder. Read-only
	 * keys are enough to listen; to upload to it (Música → Subir, #786), they have to write too.
	 */
	let { data, form, tab }: { data: PageData; form: ActionData; tab: string } = $props();

	const source = $derived(data.ownMusic);
	const problem = $derived(form && 'ownMusicProblem' in form ? form.ownMusicProblem : null);
	const ok = $derived(form && 'ownMusicOk' in form ? form.ownMusicOk : null);
	let editing = $state(false);
	let busy = $state(false);
	const when = (d: Date) =>
		d.toLocaleString('es-ES', {
			day: 'numeric',
			month: 'long',
			hour: '2-digit',
			minute: '2-digit'
		});

	// Reading the bucket: how far, every few seconds.
	$effect(() => {
		if (!source?.scanning) return;
		const every = setInterval(() => void refreshAll(), 3000);
		return () => clearInterval(every);
	});

	const submit = () => {
		busy = true;
		return async ({
			update,
			result
		}: {
			update: () => Promise<void>;
			result: { type: string };
		}) => {
			await update();
			busy = false;
			if (result.type === 'success') editing = false;
		};
	};
</script>

{#if data.family?.admin}
	<section class={section} id="tu-musica">
		<h2 class="mb-1 font-semibold">Tu música</h2>
		<p class="mb-4 text-sm text-zinc-400">
			La música que tengáis en vuestro propio almacenamiento (S3, R2, Backblaze…), en Música, para
			toda la familia; con casa también, cada uno elige en Para mí cuál ve. Seilide no la copia a
			ningún otro sitio.
		</p>

		{#if source}
			<p class="mb-1 text-sm">En <span class="text-zinc-200">{source.label}</span></p>
			{#if source.scanning}
				<p class="mb-3 text-sm text-zinc-400" role="status">
					{source.phase === 'portadas'
						? `Buscando portadas… ${source.coversDone} de ${source.coversTotal}`
						: `Buscando… ${source.total ? `${source.done} de ${source.total}` : ''}`}
				</p>
			{:else}
				<p class="mb-3 text-sm text-zinc-400">
					{source.tracks.toLocaleString('es-ES')} canciones{source.indexedAt
						? `, leídas el ${when(source.indexedAt)}`
						: ''}. Se vuelve a mirar cada día.
				</p>
			{/if}
			{#if source.problem}
				<p class="mb-3 text-sm text-amber-400">{source.problem}</p>
			{/if}
			<p class="mb-3 text-sm text-zinc-400">
				{#if source.canWrite}
					Con estas claves los mayores pueden subir música desde <a
						href="/musica/tu-musica/subir"
						class="text-amber-400 hover:underline">Música → Subir</a
					>. Lo que ya hay no se cambia ni se borra.
				{:else}
					Estas claves solo leen: basta para escuchar. Para subir música desde Seilide hacen falta
					unas que también escriban.
				{/if}
			</p>
			<div class="flex flex-wrap gap-2">
				<form method="post" action="?seccion={tab}&/ownMusicIndex" use:enhance={submit}>
					<button class={secondary} disabled={busy || source.scanning}>Volver a buscar</button>
				</form>
				<a href="/musica/tu-musica/gestion" class={secondary}>Gestión</a>
				<button class={secondary} onclick={() => (editing = !editing)}>Cambiar</button>
				<form method="post" action="?seccion={tab}&/ownMusicRemove" use:enhance={submit}>
					<button class={secondary} disabled={busy}>Quitar</button>
				</form>
			</div>
		{/if}

		{#if !source || editing}
			<form
				method="post"
				action="?seccion={tab}&/ownMusicSave"
				use:enhance={submit}
				class="mt-4 space-y-3"
			>
				<label class="block text-sm">
					Dirección (endpoint)
					<input
						name="endpoint"
						class={field}
						required
						placeholder="https://<cuenta>.r2.cloudflarestorage.com"
						autocomplete="off"
					/>
				</label>
				<div class="grid grid-cols-2 gap-3">
					<label class="block text-sm">
						Bucket
						<input name="bucket" class={field} required autocomplete="off" />
					</label>
					<label class="block text-sm">
						Región
						<input name="region" class={field} placeholder="auto" autocomplete="off" />
					</label>
				</div>
				<label class="block text-sm">
					Carpeta de la música dentro del bucket
					<input
						name="prefix"
						class={field}
						placeholder="musica/ (vacío: todo el bucket)"
						autocomplete="off"
					/>
				</label>
				<label class="block text-sm">
					Clave de acceso (Access Key ID)
					<input name="accessKeyId" class={field} required autocomplete="off" />
				</label>
				<label class="block text-sm">
					Clave secreta (Secret Access Key)
					<input
						name="secretAccessKey"
						type="password"
						class={field}
						required
						autocomplete="new-password"
					/>
				</label>
				<p class="text-xs text-zinc-500">
					Unas claves solo para ese bucket: de lectura, para escuchar; de lectura y escritura (en
					Cloudflare, «Object Read &amp; Write»), para subir también desde Seilide. Se comprueba al
					guardar. Solo para música que tengáis derecho a escuchar, y para la familia.
				</p>
				<button class={primary} disabled={busy}>{busy ? 'Comprobando…' : 'Guardar'}</button>
			</form>
		{/if}

		{#if problem}
			<p class="mt-3 text-sm text-red-400">{problem}</p>
		{:else if ok}
			<p class="mt-3 text-sm text-emerald-400">{ok}</p>
		{/if}
	</section>
{/if}
