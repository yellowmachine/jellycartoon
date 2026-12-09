<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SnapcastState } from 'comun/music.ts';
	import type { SnapStatus, SnapStream } from 'comun/snap-control.ts';
	import { trackCover } from 'comun/music.ts';
	import { primary, secondary, section } from '#lib/styles.ts';

	/**
	 * Altavoces as a satellite sees the snapserver (#751): each source playing with what it is (its
	 * own words; else the house's, if it plays), its buttons where it lets them be (else the house's
	 * «Parar», else silence for its speakers), and each group of speakers, to silence or bring back.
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

	const playing = $derived(status.streams.filter((s) => s.playing));
	/** The house plays something: it is what its pipe brings in. */
	const houseOn = $derived(Boolean(house?.active && (house.track || house.radio || house.episode)));
	/** The house's words for a source with none of its own: only if a single one plays. */
	const houseFor = (s: SnapStream) => (!s.meta && houseOn && playing.length === 1 ? house : null);
	const groupsOf = (s: SnapStream) => status.groups.filter((g) => g.streamId === s.id);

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
	{@const cover = s.meta?.artUrl ?? (h?.track ? trackCover(h.track) : (h?.radio?.favicon ?? null))}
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
					<button name="command" value="pause" class={secondary} disabled={busy}>⏸ Pausa</button>
				</form>
			{:else if s.can.play && s.playback !== 'playing'}
				<form method="POST" action="?/satelite" use:enhance={sending}>
					<input type="hidden" name="kind" value="control" />
					<input type="hidden" name="stream" value={s.id} />
					<button name="command" value="play" class={primary} disabled={busy}>▶ Seguir</button>
				</form>
			{/if}
			{#if s.can.next}
				<form method="POST" action="?/satelite" use:enhance={sending}>
					<input type="hidden" name="kind" value="control" />
					<input type="hidden" name="stream" value={s.id} />
					<button name="command" value="next" class={secondary} disabled={busy}>⏭ Siguiente</button>
				</form>
			{/if}
			{#if s.can.stop}
				<form method="POST" action="?/satelite" use:enhance={sending}>
					<input type="hidden" name="kind" value="control" />
					<input type="hidden" name="stream" value={s.id} />
					<button name="command" value="stop" class={secondary} disabled={busy}>⏹ Parar</button>
				</form>
			{:else if h}
				<!-- Its pipe lets nothing be asked of it: the house's player stops. -->
				<form method="POST" action="?/control" use:enhance={sending}>
					{#if h.paused}
						<button name="what" value="resume" class={primary} disabled={busy}>▶ Seguir</button>
					{:else}
						<button name="what" value="pause" class={secondary} disabled={busy}>⏸ Pausa</button>
					{/if}
				</form>
				<form method="POST" action="?/control" use:enhance={sending}>
					<button name="what" value="stop" class={secondary} disabled={busy}>⏹ Parar</button>
				</form>
			{:else}
				{#each groupsOf(s).filter((g) => !g.muted) as g (g.id)}
					<form method="POST" action="?/satelite" use:enhance={sending}>
						<input type="hidden" name="kind" value="silencio" />
						<input type="hidden" name="group" value={g.id} />
						<input type="hidden" name="muted" value="1" />
						<button class={secondary} disabled={busy}
							>🔇 Silenciar {g.name || g.clients.map((c) => c.name).join(', ')}</button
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
					<li class="flex items-center justify-between gap-3">
						<div class="min-w-0">
							<p class="truncate {g.muted ? 'text-zinc-500' : ''}">
								{on.map((c) => `${c.name}${c.muted ? ' (en silencio)' : ''}`).join(', ')}
							</p>
							<p class="text-xs text-zinc-500">
								{g.muted ? 'En silencio' : `«${g.streamId}»`} · {on
									.map((c) => `${c.volume} %`)
									.join(', ')}
							</p>
						</div>
						<form method="POST" action="?/satelite" use:enhance={sending}>
							<input type="hidden" name="kind" value="silencio" />
							<input type="hidden" name="group" value={g.id} />
							<input type="hidden" name="muted" value={g.muted ? '0' : '1'} />
							<button class="{secondary} shrink-0" disabled={busy}
								>{g.muted ? '🔈 Activar' : '🔇 Silenciar'}</button
							>
						</form>
					</li>
				{/if}
			{/each}
		</ul>
	</section>
{/if}

<p class="text-xs text-zinc-600">Lo cuenta el satélite · hace {ago} s</p>
