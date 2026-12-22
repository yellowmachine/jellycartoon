<script lang="ts">
	import { page } from '$app/state';
	import { enhance } from '$app/forms';
	import { formatBytes, formatDuration } from 'comun/format.ts';
	import type { AudioTrack } from 'comun/languages.ts';
	import ActionMenu from 'comun/components/ActionMenu.svelte';
	import CopyPathItem from './CopyPathItem.svelte';
	import DeleteFilmDialog from './DeleteFilmDialog.svelte';
	import InfoDialog from './InfoDialog.svelte';
	import { closeAfter, menuItem } from 'comun/components/menu.ts';

	interface Props {
		movie: {
			id: number;
			title: string;
			path: string;
			size: number;
			status: string;
			error: string | null;
			durationSec: number | null;
			video: string | null;
			audioTracks: AudioTrack[];
			subtitles: AudioTrack[];
			/** Where the file is on the host, for mpv. */
			hostPath: string | null;
			positionSec: number | null;
			completed: boolean | null;
		};
		/** Whether it can be played on the host's screen. */
		mpv: boolean;
		onrename: () => void;
	}

	let { movie, mpv, onrename }: Props = $props();
	/** A child's account only watches (#17). */
	const manage = $derived(!page.data.kid);

	const ready = $derived(movie.status === 'ready');
	// mpv starts over below that too.
	const resumeAt = $derived(
		!movie.completed && movie.positionSec && movie.positionSec > 5 ? movie.positionSec : 0
	);

	let info = $state<InfoDialog>();
	let deletion = $state<DeleteFilmDialog>();
</script>

<ActionMenu id="movie-menu-{movie.id}" plain>
	{#snippet children(close)}
		{#if ready && mpv}
			{#if resumeAt}
				<form method="post" action="?/play" use:enhance={closeAfter(close)}>
					<input type="hidden" name="id" value={movie.id} />
					<button class={menuItem}>
						▶︎ Continuar en el salón desde {formatDuration(resumeAt)}
					</button>
				</form>
			{/if}
			<form method="post" action="?/play" use:enhance={closeAfter(close)}>
				<input type="hidden" name="id" value={movie.id} />
				<input type="hidden" name="from" value="start" />
				<button class={menuItem}>
					{resumeAt ? 'Empezar desde el principio' : '▶︎ Ver en el salón'}
				</button>
			</form>
		{/if}
		{#if ready}
			<form method="post" action="?/setWatched" use:enhance={closeAfter(close)}>
				<input type="hidden" name="id" value={movie.id} />
				<input type="hidden" name="watched" value={String(!movie.completed)} />
				<button class={menuItem}>
					{movie.completed ? 'Marcar como no vista' : 'Marcar como vista'}
				</button>
			</form>
			<hr class="my-1 border-zinc-800" />
		{/if}
		{#if movie.status === 'error' && manage}
			<form method="post" action="?/retry" use:enhance={closeAfter(close)}>
				<input type="hidden" name="id" value={movie.id} />
				<button class={menuItem}>Volver a catalogar</button>
			</form>
			<hr class="my-1 border-zinc-800" />
		{/if}
		{#if manage}
			<button
				class={menuItem}
				onclick={() => {
					close();
					onrename();
				}}>Editar título</button
			>
		{/if}
		{#if movie.hostPath}
			<CopyPathItem path={movie.hostPath} label="Copiar ruta (para mpv)" onclose={close} />
		{/if}
		<button
			class={menuItem}
			onclick={() => {
				close();
				info?.open();
			}}>Información</button
		>
		{#if manage}
			<hr class="my-1 border-zinc-800" />
			<button
				class={[menuItem, 'text-red-400']}
				onclick={() => {
					close();
					deletion?.open();
				}}>Borrar…</button
			>
		{/if}
	{/snippet}
</ActionMenu>

{#if manage}<DeleteFilmDialog bind:this={deletion} film={movie} />{/if}

<InfoDialog bind:this={info} title="Información de la película">
	<dt>Fichero</dt>
	<dd>
		<span class="block font-mono text-xs break-all">{movie.path}</span>
		<span class="text-zinc-400">{formatBytes(movie.size)}</span>
	</dd>
	{#if movie.error}
		<dt>Error</dt>
		<dd class="font-mono text-xs break-words text-red-400">{movie.error}</dd>
	{/if}
	{#if movie.status === 'ready'}
		<dt>Duración</dt>
		<dd>{formatDuration(movie.durationSec) || '—'}</dd>
		<dt>Vídeo</dt>
		<dd>{movie.video ?? '—'}</dd>
		<dt>Audio</dt>
		<dd>{movie.audioTracks.map((t) => t.label).join(', ') || '—'}</dd>
		<dt>Subtítulos</dt>
		<dd>{movie.subtitles.map((t) => t.label).join(', ') || 'Ninguno'}</dd>
	{/if}
</InfoDialog>
