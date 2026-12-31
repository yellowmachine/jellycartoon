<script lang="ts">
	import TvNotice from '#lib/components/TvNotice.svelte';
	import TvHeader from '#lib/components/TvHeader.svelte';
	import { consoleColor } from '#lib/console-colors.ts';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** Each console in its colour, as the TV view's sections; lime for one not listed here. */
	const TONES: Record<string, { text: string; tone: string }> = {
		favoritos: { text: 'text-amber-300', tone: 'from-amber-400/45 via-pink-600/25' },
		nes: { text: 'text-red-300', tone: 'from-red-500/45 via-rose-600/25' },
		snes: { text: 'text-violet-300', tone: 'from-violet-500/45 via-indigo-600/25' },
		gb: { text: 'text-lime-300', tone: 'from-lime-500/45 via-green-600/25' },
		gbc: { text: 'text-amber-300', tone: 'from-amber-500/45 via-orange-600/25' },
		gba: { text: 'text-indigo-300', tone: 'from-indigo-500/45 via-violet-600/25' },
		mastersystem: { text: 'text-rose-300', tone: 'from-rose-500/45 via-red-600/25' },
		megadrive: { text: 'text-sky-300', tone: 'from-sky-500/45 via-blue-600/25' },
		atari2600: { text: 'text-orange-300', tone: 'from-orange-500/45 via-amber-700/25' },
		arcade: { text: 'text-fuchsia-300', tone: 'from-fuchsia-500/45 via-purple-600/25' },
		amstrad: { text: 'text-yellow-300', tone: 'from-yellow-500/45 via-red-600/25' },
		spectrum: { text: 'text-cyan-300', tone: 'from-cyan-500/45 via-fuchsia-700/25' },
		steam: { text: 'text-cyan-300', tone: 'from-cyan-500/45 via-slate-600/25' }
	};
	const toneOf = (id: string) => TONES[id] ?? TONES.gb;
	const plural = (n: number) => `${n} ${n === 1 ? 'juego' : 'juegos'}`;

	/** What happened with RetroDECK's card: RetroDECK comes over this page once it opens. */
	let status = $state<{ text: string; failed: boolean } | null>(null);

	async function openRetrodeck() {
		status = { text: 'Abriendo RetroDECK…', failed: false };
		const res = await fetch('/api/juegos/retrodeck', { method: 'POST' }).catch(() => null);
		if (!res?.ok) {
			const text = res ? (await res.json().catch(() => null))?.message : 'Sin conexión';
			status = { text: text ?? 'No se pudo abrir RetroDECK', failed: true };
		}
	}
</script>

<svelte:head>
	<title>Juegos · JellyCartoon</title>
</svelte:head>

<TvHeader title="Juegos" />

{#if !data.systems.length}
	<p class="text-zinc-400">
		No hay juegos: van en GAMES_DIR, en una carpeta por consola (snes, nes…), o en el Steam de
		STEAM_DIR.
	</p>
{/if}

<nav class="grid grid-cols-3 gap-8">
	{#each data.systems as s (s.id)}
		{@const t = toneOf(s.id)}
		<a
			href="/tv/juegos/{encodeURIComponent(s.id)}"
			class={[
				'retro-console group relative flex h-64 flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-zinc-900 p-8 shadow-lg transition duration-200 focus-visible:scale-105 focus-visible:border-white/30 focus-visible:shadow-2xl',
				t.text
			]}
			style:--retro={consoleColor(s.id)}
		>
			<!-- Its games' boxes: dim, so the name reads over them. Six as a mosaic; with fewer, the
			     first one over the whole card. -->
			{#if s.images.length}
				<span
					class={[
						'absolute inset-0 grid gap-0.5 opacity-35 transition-opacity duration-200 group-focus-visible:opacity-60',
						s.images.length >= 6 && 'grid-cols-3 grid-rows-2'
					]}
					aria-hidden="true"
				>
					{#each s.images.length >= 6 ? s.images : s.images.slice(0, 1) as src (src)}
						<img {src} alt="" class="h-full w-full object-cover" />
					{/each}
				</span>
			{/if}
			<span class={['absolute inset-0 bg-gradient-to-br to-transparent', t.tone]} aria-hidden="true"
			></span>
			<span
				class="absolute inset-0 bg-gradient-to-t from-zinc-950/95 via-zinc-950/40 to-zinc-950/10"
				aria-hidden="true"
			></span>
			<SectionIcon name="juegos" class="relative h-20 w-20 drop-shadow-lg" />
			<span class="relative">
				<span class="retro-name block text-white">{s.name}</span>
				<span class="mt-1 block text-xl text-zinc-200">{plural(s.count)}</span>
			</span>
		</a>
	{/each}
	{#if data.retrodeck}
		<!-- Not a console: RetroDECK's own menu on the PC with the screen, with all its games. -->
		<button
			type="button"
			onclick={openRetrodeck}
			style:--retro="#fb923c"
			class="retro-console group relative flex h-64 flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-zinc-900 p-8 text-left text-orange-300 shadow-lg transition duration-200 focus-visible:scale-105 focus-visible:border-white/30 focus-visible:shadow-2xl"
		>
			<span
				class="absolute inset-0 bg-gradient-to-br from-orange-500/45 via-amber-600/25 to-transparent"
				aria-hidden="true"
			></span>
			<SectionIcon name="juegos" class="relative h-20 w-20 drop-shadow-lg" />
			<span class="relative">
				<span class="retro-name block text-white">RetroDECK</span>
				<span class="mt-1 block text-xl text-zinc-200">En el PC del salón</span>
			</span>
		</button>
	{/if}
</nav>

{#if status}
	<TvNotice tone={status.failed ? 'error' : 'info'} class="mt-8">
		{status.text}
	</TvNotice>
{/if}

<!-- At the end, so the remote starts on the consoles. -->
<div class="mt-16 flex justify-center gap-8">
	{#if data.gamepads}
		<a
			href="/tv/juegos/mando-principal"
			class="rounded-lg px-4 py-2 text-xl text-zinc-500 hover:text-zinc-300 focus-visible:text-zinc-100"
			>Mando principal</a
		>
	{/if}
	<a
		href="/tv/juegos/estadisticas"
		class="rounded-lg px-4 py-2 text-xl text-zinc-500 hover:text-zinc-300 focus-visible:text-zinc-100"
		>Estadísticas de juego</a
	>
</div>
