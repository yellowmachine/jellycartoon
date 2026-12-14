<script lang="ts">
	import { enhance } from '$app/forms';
	import MediaIcon from 'comun/components/MediaIcon.svelte';
	import type { SnapcastState } from 'comun/music.ts';
	import { HOUSE_STREAM, type SnapStatus, type SnapStream } from 'comun/snap-control.ts';
	import { trackCover } from 'comun/music.ts';
	import { primary, secondary, section } from '#lib/styles.ts';

	/**
	 * Altavoces as a satellite sees the snapserver (#751): each source playing with what it is (its
	 * own words; else the house's, if it plays), its buttons where it lets them be (else the house's
	 * «Parar», else silence for its speakers), and each group of speakers, to silence or bring back,
	 * with each speaker's volume, also with nothing playing (#762).
	 */
	let {
		status,
		at,
		house,
		problem
	}: {
		status: SnapStatus;
		at: number;
		/** The house's player, if it answered: its title, and its «Parar». */
		house: SnapcastState | null;
		problem: string | null;
	} = $props();

	const groupsOf = (s: SnapStream) => status.groups.filter((g) => g.streamId === s.id);
	/** Playing, and some speaker on it (the house's «Voz» between answers has none). */
	const playing = $derived(
		status.streams.filter(
			(s) => s.playing && groupsOf(s).some((g) => g.clients.some((c) => c.connected))
		)
	);
	/** The house plays something: it is what its pipe brings in. */
	const houseOn = $derived(Boolean(house?.active && (house.track || house.radio || house.episode)));
	/**
	 * The house's words: for its own source (its cover, as the snapserver's is only at home), or a
	 * source with none of its own while a single one plays (a house without its control script).
	 */
	const houseFor = (s: SnapStream) =>
		houseOn && (s.id === HOUSE_STREAM || (!s.meta && playing.length === 1)) ? house : null;
	/** Only a cover the browser can open from anywhere. */
	const webCover = (s: SnapStream) =>
		s.meta?.artUrl?.startsWith('https://') ? s.meta.artUrl : null;

	let busy = $state(false);
	const sending = () => {
		busy = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			busy = false;
		};
	};

	let now = $state(Date.now());
	$effect(() => {
		const id = setInterval(() => (now = Date.now()), 5_000);
		return () => clearInterval(id);
	});
	const ago = $derived(Math.max(0, Math.round((now - at) / 1000)));
</script>

{#if !playing.length}
	<p class="{section} text-zinc-400">No suena nada en los altavoces.</p>
{/if}

{#each playing as s (s.id)}
	{@const h = houseFor(s)}
	{@const cover =
		(h?.track ? trackCover(h.track) : null) ?? webCover(s) ?? h?.radio?.favicon ?? null}
	<section class="{section} flex flex-col gap-4">
		<div class="flex items-center gap-4">
			{#if cover}<img src={cover} alt="" class="size-20 shrink-0 rounded-md object-cover" />{/if}
			<div class="min-w-0">
				{#if s.meta?.title}
					<p class="truncate text-lg font-semibold">{s.meta.title}</p>
					<p class="truncate text-zinc-400">
						{[s.meta.artist, s.meta.album].filter(Boolean).join(' · ')}
					</p>
				{:else if h?.track}
					<p class="truncate text-lg font-semibold">{h.track.title}</p>
					<p class="truncate text-zinc-400">
						{h.track.artist}{h.track.album ? ` · ${h.track.album}` : ''}
					</p>
				{:else if h?.radio}
					<p class="truncate text-lg font-semibold">{h.radio.name}</p>
					<p class="truncate text-zinc-400">{h.nowPlaying ?? 'Radio'}</p>
				{:else if h?.episode}
					<p class="truncate text-lg font-semibold">{h.episode.title}</p>
					<p class="truncate text-zinc-400">{h.episode.subtitle}</p>
				{:else}
					<p class="truncate text-lg font-semibold">Suena «{s.id}»</p>
				{/if}
				<p class="mt-1 text-sm text-zinc-500">
					{s.playback === 'paused' || h?.paused ? 'En pausa' : 'Sonando'}
				</p>
			</div>
		</div>

		<div class="flex flex-wrap gap-2">
			{#if s.can.pause && s.playback === 'playing'}
				<form method="POST" action="?/satelite" use:enhance={sending}>
					<input type="hidden" name="kind" value="control" />
					<input type="hidden" name="stream" value={s.id} />
					<button name="command" value="pause" class={secondary} disabled={busy}
						><MediaIcon name="pause" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Pausa</button
					>
				</form>
			{:else if s.can.play && s.playback !== 'playing'}
				<form method="POST" action="?/satelite" use:enhance={sending}>
					<input type="hidden" name="kind" value="control" />
					<input type="hidden" name="stream" value={s.id} />
					<button name="command" value="play" class={primary} disabled={busy}
						><MediaIcon name="play" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Seguir</button
					>
				</form>
			{/if}
			{#if s.can.next}
				<form method="POST" action="?/satelite" use:enhance={sending}>
					<input type="hidden" name="kind" value="control" />
					<input type="hidden" name="stream" value={s.id} />
					<button name="command" value="next" class={secondary} disabled={busy}
						><MediaIcon
							name="next"
							class="mr-1.5 inline h-4 w-4 align-[-0.15em]"
						/>Siguiente</button
					>
				</form>
			{/if}
			{#if s.can.stop}
				<form method="POST" action="?/satelite" use:enhance={sending}>
					<input type="hidden" name="kind" value="control" />
					<input type="hidden" name="stream" value={s.id} />
					<button name="command" value="stop" class={secondary} disabled={busy}
						><MediaIcon name="stop" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Parar</button
					>
				</form>
			{:else if h}
				<!-- Its pipe lets nothing be asked of it: the house's player stops. -->
				<form method="POST" action="?/control" use:enhance={sending}>
					{#if h.paused}
						<button name="what" value="resume" class={primary} disabled={busy}
							><MediaIcon name="play" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Seguir</button
						>
					{:else}
						<button name="what" value="pause" class={secondary} disabled={busy}
							><MediaIcon name="pause" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Pausa</button
						>
					{/if}
				</form>
				<form method="POST" action="?/control" use:enhance={sending}>
					<button name="what" value="stop" class={secondary} disabled={busy}
						><MediaIcon name="stop" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Parar</button
					>
				</form>
			{:else}
				{#each groupsOf(s).filter((g) => !g.muted) as g (g.id)}
					<form method="POST" action="?/satelite" use:enhance={sending}>
						<input type="hidden" name="kind" value="silencio" />
						<input type="hidden" name="group" value={g.id} />
						<input type="hidden" name="muted" value="1" />
						<button class={secondary} disabled={busy}
							><MediaIcon name="muted" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Silenciar {g.name ||
								g.clients.map((c) => c.name).join(', ')}</button
						>
					</form>
				{/each}
			{/if}
		</div>
	</section>
{/each}

{#if problem}<p class="mb-4 text-sm text-red-400">{problem}</p>{/if}

{#if status.groups.length}
	<section class={section}>
		<h2 class="mb-2 font-semibold">Dónde</h2>
		<ul class="flex flex-col gap-3 text-sm">
			{#each status.groups as g (g.id)}
				{@const on = g.clients.filter((c) => c.connected)}
				{#if on.length}
					<li class="flex items-start justify-between gap-3">
						<div class="min-w-0 flex-1">
							<p class="truncate {g.muted ? 'text-zinc-500' : ''}">
								{on.map((c) => `${c.name}${c.muted ? ' (en silencio)' : ''}`).join(', ')}
							</p>
							<p class="text-xs text-zinc-500">
								{g.muted ? 'En silencio' : `«${g.streamId}»`}
							</p>
							<!-- Each speaker's volume, also with nothing playing: an alarm's music rises to it (#762). -->
							{#each on as c (c.id)}
								<form
									method="POST"
									action="?/satelite"
									use:enhance={sending}
									class="mt-2 flex items-center gap-2"
								>
									<input type="hidden" name="kind" value="volumen" />
									<input type="hidden" name="client" value={c.id} />
									<label class="flex min-w-0 flex-1 items-center gap-2 text-xs text-zinc-400">
										{#if on.length > 1}<span class="w-20 shrink-0 truncate">{c.name}</span>{/if}
										<input
											type="range"
											name="percent"
											min="0"
											max="100"
											step="5"
											value={c.volume}
											aria-label="Volumen de {c.name}"
											class="min-w-0 flex-1 accent-amber-500"
											disabled={busy}
											onchange={(e) => e.currentTarget.form?.requestSubmit()}
										/>
										<span class="w-10 shrink-0 text-right tabular-nums">{c.volume} %</span>
									</label>
								</form>
							{/each}
						</div>
						<form method="POST" action="?/satelite" use:enhance={sending}>
							<input type="hidden" name="kind" value="silencio" />
							<input type="hidden" name="group" value={g.id} />
							<input type="hidden" name="muted" value={g.muted ? '0' : '1'} />
							<button class="{secondary} shrink-0" disabled={busy}
								><MediaIcon
									name={g.muted ? 'volume' : 'muted'}
									class="mr-1.5 inline h-4 w-4 align-[-0.15em]"
								/>{g.muted ? 'Activar' : 'Silenciar'}</button
							>
						</form>
					</li>
				{/if}
			{/each}
		</ul>
	</section>
{/if}

<p class="text-xs text-zinc-600">Lo cuenta el satélite · hace {ago} s</p>
