<script lang="ts">
	import TvNotice from '#lib/components/TvNotice.svelte';
	import TvHeader from '#lib/components/TvHeader.svelte';
	import TvPoster from '#lib/components/TvPoster.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** What happened with the last one chosen: Big Picture comes over this page once it opens. */
	let status = $state<{ text: string; failed: boolean } | null>(null);

	async function launch(game: { appid: number; name: string }) {
		await open(`/api/juegos/steam/${game.appid}`, `Abriendo «${game.name}» en Steam…`);
	}

	/** Big Picture alone: Steam's library and store, to browse; the remote's power button comes back. */
	async function bigPicture() {
		await open('/api/juegos/steam/bigpicture', 'Abriendo Steam en Big Picture…');
	}

	async function open(url: string, text: string) {
		status = { text, failed: false };
		const res = await fetch(url, { method: 'POST' }).catch(() => null);
		if (!res?.ok) {
			const text = res ? (await res.json().catch(() => null))?.message : 'Sin conexión';
			status = { text: text ?? 'No se pudo abrir Steam', failed: true };
		}
	}
</script>

<svelte:head>
	<title>Steam · JellyCartoon</title>
</svelte:head>

<TvHeader title="Steam" />

{#if !data.canLaunch}
	<p class="mb-8 text-xl text-amber-300">
		Sin el servicio de Steam en el PC del salón (STEAM_SOCKET): los juegos no se pueden abrir desde
		aquí.
	</p>
{/if}
{#if status}
	<TvNotice tone={status.failed ? 'error' : 'info'} class="mb-8">
		{status.text}
	</TvNotice>
{/if}

<div class="grid grid-cols-6 gap-8">
	<button type="button" onclick={bigPicture} disabled={!data.canLaunch} class="group tv-card">
		<div
			class="tv-frame flex aspect-[2/3] flex-col items-center justify-center gap-3 bg-gradient-to-br from-sky-700 via-slate-800 to-zinc-900 p-4 text-center"
		>
			<span class="text-4xl font-bold text-white">Steam</span>
			<span class="text-lg text-sky-200">Biblioteca y tienda</span>
		</div>
		<p class="tv-card-heading mt-3 truncate font-semibold group-focus-visible:text-sky-300">
			Big Picture
		</p>
	</button>
	{#each data.games as g (g.appid)}
		<button
			type="button"
			onclick={() => launch(g)}
			disabled={!data.canLaunch}
			class="group tv-card"
		>
			<TvPoster
				src={g.cover}
				shape="poster"
				heading={g.name}
				accent="group-focus-visible:text-sky-300"
			/>
		</button>
	{/each}
</div>
