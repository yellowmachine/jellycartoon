<script lang="ts">
	import { onDestroy } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import GameClip from 'comun/components/games/GameClip.svelte';
	import { ClipFocus } from 'comun/clip-focus.svelte.ts';
	import { poll } from 'comun/poll.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const clips = $derived(data.clips);
	const busy = $derived(clips.making.length > 0 || (clips.waiting > 0 && !clips.paused));

	// While they are made.
	$effect(() => {
		if (busy) return poll(invalidateAll, 3000);
	});

	const shown = new ClipFocus();
	onDestroy(() => shown.leave());

	/** More than any console has. */
	const ALL = 1_000_000;
	const COUNTS = [25, 100, 500];
	const number = (n: number) => n.toLocaleString('es');
	const button = 'rounded-md border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-900';
	const small = 'rounded-md border border-zinc-700 px-2 py-1 text-xs hover:bg-zinc-800';
</script>

<svelte:head>
	<title>Vídeos · Juegos · JellyCartoon</title>
</svelte:head>

{#snippet action(name: string, label: string)}
	<form method="post" action="?/{name}" use:enhance>
		<button class={button}>{label}</button>
	</form>
{/snippet}

<p class="mb-6 text-zinc-400">
	Unos segundos de cada juego, sin sonido, que salen en su tarjeta al quedarse en ella y en su
	página. La casa abre el juego sin pantalla, pulsa sus botones y guarda lo que más se mueve; si no
	se mueve nada, se queda la carátula. Si alguien juega en la tele o en un ordenador, a los dos
	minutos se graba su partida, y ese vídeo sustituye al otro.
</p>

{#if form?.message}
	<p role="alert" class="mb-4 text-sm text-red-400">{form.message}</p>
{/if}

{#if !clips.possible}
	<p class="text-zinc-400">En este equipo no se pueden hacer: no hay emuladores para él.</p>
{:else}
	<section class="mb-8 rounded-xl border border-white/10 bg-zinc-900 p-4">
		<div class="flex flex-wrap items-center gap-3">
			<p class="mr-auto text-sm" aria-live="polite">
				{#if clips.paused}
					En pausa · {number(clips.waiting)} esperando
				{:else if busy}
					Haciendo vídeos · {number(clips.waiting)} esperando
				{:else}
					Nada en marcha
				{/if}
			</p>
			{#if clips.paused}
				{@render action('resume', 'Seguir')}
			{:else if busy}
				{@render action('pause', 'Pausar')}
			{/if}
			{#if clips.waiting}
				{@render action('cancel', 'Cancelar los que esperan')}
			{/if}
			<form
				method="post"
				action="?/atOnce"
				use:enhance={() =>
					({ update }) =>
						update({ reset: false })}
			>
				<label class="flex items-center gap-2 text-sm text-zinc-400">
					A la vez
					<select
						name="atOnce"
						value={String(clips.atOnce)}
						onchange={(e) => e.currentTarget.form?.requestSubmit()}
						class="rounded-md border-zinc-700 bg-zinc-950 py-1 text-sm"
					>
						<option value="1">1</option>
						<option value="2">2</option>
						<option value="4">4</option>
					</select>
				</label>
			</form>
		</div>
		{#if clips.making.length}
			<ul class="mt-3 text-sm text-zinc-400">
				{#each clips.making as g (`${g.system}/${g.file}`)}
					<li class="truncate">{g.title} · {g.console}</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="mb-8">
		<h2 class="mb-2 text-lg font-semibold">Por consola</h2>
		<ul class="divide-y divide-white/10 rounded-xl border border-white/10 bg-zinc-900">
			{#each clips.systems as s (s.id)}
				<li class="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<p>{s.name}</p>
						<p class="text-sm text-zinc-400">
							{[
								`${number(s.ready)} de ${number(s.total)} con vídeo`,
								s.waiting && `${number(s.waiting)} en cola`,
								s.nothing && `${number(s.nothing)} sin nada que enseñar o quitados`,
								s.failed && `${number(s.failed)} fallidos`
							]
								.filter(Boolean)
								.join(' · ')}
						</p>
					</div>
					{#if s.left}
						<form method="post" action="?/ask" use:enhance class="flex shrink-0 gap-2">
							<input type="hidden" name="system" value={s.id} />
							<select
								name="count"
								aria-label="Cuántos de {s.name}"
								class="rounded-md border-zinc-700 bg-zinc-950 py-1 text-sm"
							>
								{#each COUNTS.filter((n) => n < s.left) as n (n)}
									<option value={n}>Los {n} siguientes</option>
								{/each}
								<option value={ALL}>Los {number(s.left)} que faltan</option>
							</select>
							<button
								class="rounded-md bg-lime-400 px-3 py-1.5 text-sm font-semibold text-zinc-950 hover:bg-lime-300"
								>Hacer</button
							>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	</section>

	{#if clips.failures}
		<details class="mb-8 rounded-xl border border-white/10 bg-zinc-900">
			<summary class="cursor-pointer px-4 py-3 text-sm text-red-400"
				>Fallidos ({number(clips.failures)})</summary
			>
			<div class="px-4 pb-3">{@render action('retry', 'Reintentar todos')}</div>
			<ul class="max-h-96 divide-y divide-white/10 overflow-auto border-t border-white/10">
				{#each clips.failed as g (g.id)}
					<li class="px-4 py-2 text-sm">
						{g.title} <span class="text-zinc-500">· {g.console}</span>
						<span class="block text-xs break-words text-red-400">{g.error}</span>
					</li>
				{/each}
			</ul>
		</details>
	{/if}

	{#if clips.last.length}
		<section>
			<h2 class="mb-1 text-lg font-semibold">Los últimos</h2>
			<p class="mb-3 text-sm text-zinc-400">
				Pasa el ratón o toca para verlo. «Quitar» deja su carátula, y ningún lote lo vuelve a hacer.
			</p>
			<div class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
				{#each clips.last as g (g.id)}
					<div>
						<button
							type="button"
							class="relative block aspect-[4/3] w-full overflow-hidden rounded-lg bg-zinc-800"
							aria-label="Ver el vídeo de {g.title}"
							{...shown.on(String(g.id))}
							onclick={() => (shown.shown = String(g.id))}
						>
							{#if g.url}
								<!-- Its first picture: the browser asks only for the start of the file. -->
								<video
									src="{g.url}#t=0.1"
									preload="metadata"
									muted
									playsinline
									tabindex="-1"
									class="h-full w-full bg-black object-contain"
								></video>
								{#if shown.shown === String(g.id)}<GameClip src={g.url} />{/if}
							{/if}
						</button>
						<p class="mt-1 truncate text-sm">{g.title}</p>
						<p class="truncate text-xs text-zinc-400">
							{g.console}{g.played ? ' · de una partida' : ''}
						</p>
						<div class="mt-1 flex gap-2">
							<form method="post" action="?/remove" use:enhance>
								<input type="hidden" name="id" value={g.id} />
								<button class={small}>Quitar</button>
							</form>
							{#if g.played}
								<form method="post" action="?/remake" use:enhance>
									<input type="hidden" name="id" value={g.id} />
									<button class={small}>Volver al automático</button>
								</form>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		</section>
	{/if}
{/if}
