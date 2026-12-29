<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { formatBytes, formatDuration } from 'comun/format.ts';
	import { thumbChanged } from 'comun/thumb.svelte.ts';
	import type { AudioTrack, SubtitleTrack } from 'comun/languages.ts';
	import ActionMenu from 'comun/components/ActionMenu.svelte';
	import CopyPathItem from './CopyPathItem.svelte';
	import InfoDialog from './InfoDialog.svelte';
	import { closeAfter, menuItem } from 'comun/components/menu.ts';
	import { listenToEpisode } from 'comun/episode-listening.svelte.ts';
	import SnapcastListen from './SnapcastListen.svelte';

	interface Props {
		episode: {
			id: number;
			status: string;
			positionSec: number | null;
			completed: boolean | null;
			durationSec: number | null;
			error: string | null;
			sourcePath: string;
			sourceSize: number;
			sourceRemoved: boolean;
			outputSize: number | null;
			convertSec: number | null;
			audioTracks: AudioTrack[];
			subtitles: SubtitleTrack[];
			/** Out of «Seguir viendo» by hand. */
			dismissed?: boolean | null;
			/** Its light 720p version (light.ts): asked for, being made, there, or failed; null, none. */
			light?: 'pending' | 'processing' | 'ready' | 'error' | null;
			/** Path to the video on the host, for mpv; only once converted. */
			playlist?: string | null;
			/**
			 * Subtitles made by Whisper, where there is one: the languages of its audio without
			 * subtitles of their own, and how the last request goes.
			 */
			autoSubtitles?: {
				languages: { lang: string; label: string }[];
				job:
					| { state: 'queued'; lang: string }
					| { state: 'running'; lang: string; done: number; total: number }
					| { state: 'failed'; lang: string; message: string }
					| null;
			} | null;
		};
		/** Whether it can be played on the host's screen. */
		salon: boolean;
		/** Episodes before this one in the series not watched yet: «hasta este» marks them and it. */
		previousUnwatched: number;
		/** The user's lists, and whether this episode is in each one. */
		lists: { id: number; name: string; added: boolean }[];
		/**
		 * «🎧 Escuchar» (#154): its title, «Friends · T1 E2» under it, and the audio chosen in
		 * Ajustes.
		 */
		listen?: { title: string; subtitle: string; lang: string | null };
		onrename: () => void;
		ondelete: () => void;
	}

	let { episode, salon, previousUnwatched, lists, listen, onrename, ondelete }: Props = $props();

	const ready = $derived(episode.status === 'ready');
	/** A child's account only watches (#17). */
	const manage = $derived(!page.data.kid);
	// The player ignores the first seconds too: it starts over below that.
	const resumeAt = $derived(
		!episode.completed && episode.positionSec && episode.positionSec > 5 ? episode.positionSec : 0
	);

	let info = $state<InfoDialog>();
	let regenerating = $state(false);

	const statusLabel = $derived(
		{
			ready: 'Convertido',
			processing: 'Convirtiendo',
			pending: 'En cola',
			error: 'Error al convertir',
			ignored: 'No se convertirá'
		}[episode.status] ?? episode.status
	);
</script>

{#snippet item(label: string)}
	<span class={menuItem}>{label}</span>
{/snippet}

{#snippet subtitlesFor(
	language: { lang: string; label: string },
	job: NonNullable<Props['episode']['autoSubtitles']>['job'],
	close: () => void,
	inside: boolean
)}
	{@const remake = episode.subtitles.some((s) => s.file === `sub_auto_${language.lang}.vtt`)}
	{@const failed = job?.state === 'failed' && job.lang === language.lang ? job : null}
	<form method="post" action="?/autoSubtitles" use:enhance={closeAfter(close)}>
		<input type="hidden" name="id" value={episode.id} />
		<input type="hidden" name="lang" value={language.lang} />
		<button class="w-full {inside ? 'pl-4' : ''}" title={failed?.message}>
			{@render item(
				inside
					? `${failed ? 'Reintentar en' : remake ? 'Rehacer en' : 'En'} ${language.label}`
					: `${failed ? 'Reintentar subtítulos' : remake ? 'Rehacer subtítulos' : 'Subtítulos automáticos'} en ${language.label}`
			)}
		</button>
	</form>
{/snippet}

<!-- Just the dots, quiet beside the title: their circle shows on hover and while its menu is open. -->
{#snippet dots()}
	<svg viewBox="0 0 24 24" class="h-5 w-5" fill="currentColor" aria-hidden="true">
		<circle cx="12" cy="5.5" r="1.9" />
		<circle cx="12" cy="12" r="1.9" />
		<circle cx="12" cy="18.5" r="1.9" />
	</svg>
{/snippet}

<ActionMenu
	id="episode-menu-{episode.id}"
	icon={dots}
	buttonClass="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-700/70 hover:text-white has-[+:popover-open]:bg-zinc-700/70 has-[+:popover-open]:text-white pointer-coarse:h-11 pointer-coarse:w-11"
>
	{#snippet children(close)}
		<!-- Watching it. -->
		{#if ready}
			{#if resumeAt}
				<a href="/watch/{episode.id}"
					>{@render item(`Continuar desde ${formatDuration(resumeAt)}`)}</a
				>
			{/if}
			<a href="/watch/{episode.id}?t=0"
				>{@render item(resumeAt ? 'Empezar desde el principio' : '▶︎ Ver')}</a
			>
			{#if listen && manage && episode.audioTracks.length}
				<!-- Only its audio, in the music player: it goes on with the screen off (#154). -->
				<button
					type="button"
					class="w-full"
					onclick={() => {
						listenToEpisode({
							id: episode.id,
							title: listen.title,
							subtitle: listen.subtitle,
							audioTracks: episode.audioTracks,
							lang: listen.lang,
							durationSec: episode.durationSec,
							positionSec: resumeAt
						});
						close();
					}}
				>
					{@render item(resumeAt ? `🎧 Escuchar desde ${formatDuration(resumeAt)}` : '🎧 Escuchar')}
				</button>
				{#if page.data.snapcast}
					<SnapcastListen
						episodeId={episode.id}
						startSec={() => null}
						itemClass={menuItem}
						onsent={close}
					/>
				{/if}
			{/if}
			{#if salon}
				{#if resumeAt}
					<form method="post" action="?/salon" use:enhance={closeAfter(close)}>
						<input type="hidden" name="id" value={episode.id} />
						<button class="w-full">
							{@render item(`▶︎ Continuar en el salón desde ${formatDuration(resumeAt)}`)}
						</button>
					</form>
				{/if}
				<form method="post" action="?/salon" use:enhance={closeAfter(close)}>
					<input type="hidden" name="id" value={episode.id} />
					<input type="hidden" name="from" value="start" />
					<button class="w-full">
						{@render item(
							resumeAt ? 'Empezar en el salón desde el principio' : '▶︎ Ver en el salón'
						)}
					</button>
				</form>
			{/if}

			<!-- Yours: whether you saw it, and your lists. -->
			<hr class="my-1 border-zinc-800" />
			<form method="post" action="?/setWatched" use:enhance={closeAfter(close)}>
				<input type="hidden" name="id" value={episode.id} />
				<input type="hidden" name="watched" value={String(!episode.completed)} />
				<button class="w-full">
					{@render item(episode.completed ? 'Marcar como no visto' : 'Marcar como visto')}
				</button>
			</form>
			{#if previousUnwatched}
				<form method="post" action="?/markPreviousWatched" use:enhance={closeAfter(close)}>
					<input type="hidden" name="id" value={episode.id} />
					<button class="w-full">
						{@render item(
							`Marcar hasta este como vistos (${previousUnwatched + (episode.completed ? 0 : 1)})`
						)}
					</button>
				</form>
			{/if}
			{#if resumeAt && !episode.dismissed}
				<!-- Begun and not to be finished: out of «Seguir viendo», without saying it was seen. -->
				<form method="post" action="?/dismiss" use:enhance={closeAfter(close)}>
					<input type="hidden" name="id" value={episode.id} />
					<button class="w-full">{@render item('Quitar de «Seguir viendo»')}</button>
				</form>
			{/if}
			<p class="px-3 pt-2 pb-0.5 text-xs text-zinc-500">Añadir a</p>
			{#each lists as list (list.id)}
				<!-- Stays open: it is common to add the same episode to several lists. -->
				<form method="post" action="?/toggleList" use:enhance>
					<input type="hidden" name="id" value={episode.id} />
					<input type="hidden" name="list" value={list.id} />
					<button
						class="flex w-full items-center gap-2 rounded px-3 py-1.5 text-left hover:bg-zinc-800"
						aria-pressed={list.added}
					>
						<span class="w-4 shrink-0 text-amber-400">{list.added ? '✓' : ''}</span>
						<span class="truncate">{list.name}</span>
					</button>
				</form>
			{:else}
				<a href="/lists">{@render item('Crear una lista…')}</a>
			{/each}
		{/if}

		<!-- Looking after it: grown-ups only (#17). -->
		{#if manage}
			<hr class="my-1 border-zinc-800" />
			{#if episode.status === 'error' || episode.status === 'ignored'}
				<form method="post" action="?/retry" use:enhance={closeAfter(close)}>
					<input type="hidden" name="id" value={episode.id} />
					<button class="w-full">
						{@render item(
							episode.status === 'error' ? 'Reintentar la conversión' : 'Convertir de todos modos'
						)}
					</button>
				</form>
				{#if episode.status === 'error'}
					<form method="post" action="?/ignore" use:enhance={closeAfter(close)}>
						<input type="hidden" name="id" value={episode.id} />
						<button class="w-full">{@render item('Ignorar (no convertir)')}</button>
					</form>
				{/if}
			{/if}
			<button
				class="w-full"
				onclick={() => {
					close();
					onrename();
				}}
			>
				{@render item('Editar título')}
			</button>
			{#if ready && episode.autoSubtitles}
				{@const job = episode.autoSubtitles.job}
				{@const languages = episode.autoSubtitles.languages}
				{#if job?.state === 'running' || job?.state === 'queued'}
					<p class="px-3 py-1.5 text-sm text-zinc-400">
						{job.state === 'queued'
							? 'Subtítulos: esperando turno…'
							: `Haciendo subtítulos… ${job.total ? `${Math.round((job.done / job.total) * 100)} %` : ''}`}
					</p>
				{:else if languages.length === 1}
					{@render subtitlesFor(languages[0]!, job, close, false)}
				{:else if languages.length}
					<!-- One per language: a film may have eight tracks, and only the one watched matters. -->
					<details>
						<summary class="{menuItem} cursor-pointer list-none">Subtítulos automáticos…</summary>
						{#each languages as language (language.lang)}
							{@render subtitlesFor(language, job, close, true)}
						{/each}
					</details>
				{/if}
			{/if}
			{#if ready}
				<form
					method="post"
					action="?/regenerateThumbnail"
					use:enhance={() => {
						regenerating = true;
						return async ({ result, update }) => {
							await update();
							if (result.type === 'success') thumbChanged(episode.id);
							regenerating = false;
							close();
						};
					}}
				>
					<input type="hidden" name="id" value={episode.id} />
					<button class="w-full" disabled={regenerating}>
						{@render item(regenerating ? 'Sacando miniatura…' : 'Otra miniatura')}
					</button>
				</form>
				{#if episode.light !== undefined}
					<!-- 720p for the phone away from home (light.ts), made after the conversions. -->
					{#if episode.light === 'pending' || episode.light === 'processing'}
						<form method="post" action="?/removeLight" use:enhance={closeAfter(close)}>
							<input type="hidden" name="id" value={episode.id} />
							<button class="w-full">
								{@render item(
									episode.light === 'processing'
										? 'Haciendo la versión ligera… (parar)'
										: 'Versión ligera en cola (quitar)'
								)}
							</button>
						</form>
					{:else if episode.light === 'ready'}
						<form method="post" action="?/removeLight" use:enhance={closeAfter(close)}>
							<input type="hidden" name="id" value={episode.id} />
							<button class="w-full">{@render item('Quitar la versión ligera (720p)')}</button>
						</form>
					{:else}
						<form method="post" action="?/light" use:enhance={closeAfter(close)}>
							<input type="hidden" name="id" value={episode.id} />
							<button class="w-full">
								{@render item(
									episode.light === 'error'
										? 'Reintentar la versión ligera (720p)'
										: 'Crear versión ligera (720p)'
								)}
							</button>
						</form>
					{/if}
				{/if}
			{/if}
			{#if episode.playlist}
				<CopyPathItem
					path={episode.playlist}
					label="Copiar ruta (para mpv u otro reproductor)"
					onclose={close}
				/>
			{/if}
		{/if}

		<hr class="my-1 border-zinc-800" />
		<button
			class="w-full"
			onclick={() => {
				close();
				info?.open();
			}}
		>
			{@render item('Información')}
		</button>
		{#if manage}
			<hr class="my-1 border-zinc-800" />
			<button
				class="w-full text-red-400"
				onclick={() => {
					close();
					ondelete();
				}}
			>
				{@render item('Borrar capítulo…')}
			</button>
		{/if}
	{/snippet}
</ActionMenu>

<InfoDialog bind:this={info} title="Información del capítulo">
	<dt>Estado</dt>
	<dd>
		{statusLabel}
		{#if episode.error}
			<span class="mt-1 block font-mono text-xs break-words text-red-400">{episode.error}</span>
		{/if}
	</dd>
	{#if episode.durationSec}
		<dt>Duración</dt>
		<dd>{formatDuration(episode.durationSec)}</dd>
	{/if}
	<dt>Original</dt>
	<dd>
		<span class="block font-mono text-xs break-all">{episode.sourcePath}</span>
		<span class="text-zinc-400">
			{formatBytes(episode.sourceSize)}{#if episode.sourceRemoved}
				· borrado tras convertirlo{/if}
		</span>
	</dd>
	{#if ready}
		<dt>Convertido</dt>
		<dd>
			{formatBytes(episode.outputSize)}{#if episode.convertSec}
				· tardó {formatDuration(episode.convertSec)}{/if}
		</dd>
		<dt>Audio</dt>
		<dd>{episode.audioTracks.map((t) => t.label).join(', ') || '—'}</dd>
		<dt>Subtítulos</dt>
		<dd>{episode.subtitles.map((t) => t.label).join(', ') || 'Ninguno'}</dd>
	{/if}
</InfoDialog>
