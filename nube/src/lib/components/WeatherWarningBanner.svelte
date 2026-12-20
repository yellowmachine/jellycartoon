<!--
@component
AEMET's orange and red warnings where the family lives (#780), on every page: level, phenomenon,
when and the zone; tapped, AEMET's text. «Visto» hides it for this person on this device until it
is over; if it rises (orange → red) it is another warning, and comes back. Asked again every 15
minutes, as the server keeps AEMET's feed that long.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';

	interface Warning {
		key: string;
		level: 'naranja' | 'rojo';
		phenomenon: string;
		zone: string;
		onset: number;
		expires: number;
		headline: string;
		description: string;
		instruction: string;
	}

	const ASK_MS = 15 * 60_000;

	let warnings = $state<Warning[]>([]);
	/** Seen: its key, and when it is over (to forget it then). */
	let seen = $state<Record<string, number>>({});
	let open = $state<string | null>(null);
	let now = $state(Date.now());

	const seenKey = $derived(`avisos-aemet-vistos:${page.data.user?.id ?? ''}`);
	const showing = $derived(warnings.filter((w) => w.expires > now && !(w.key in seen)));

	async function load() {
		const res = await fetch('/api/tiempo/avisos').catch(() => null);
		if (res?.ok) warnings = await res.json();
		now = Date.now();
	}

	function readSeen() {
		try {
			const all = JSON.parse(localStorage.getItem(seenKey) ?? '{}') as Record<string, number>;
			seen = Object.fromEntries(Object.entries(all).filter(([, until]) => until > Date.now()));
		} catch {
			seen = {};
		}
	}

	function markSeen(w: Warning) {
		seen = { ...seen, [w.key]: w.expires };
		try {
			localStorage.setItem(seenKey, JSON.stringify(seen));
		} catch {
			// No storage: hidden until the page is reloaded.
		}
	}

	const day = (ms: number) => new Date(ms).toDateString();
	const hour = (ms: number) =>
		new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

	/** «hoy», «mañana» or «el jueves 24». */
	function dayName(ms: number) {
		if (day(ms) === day(now)) return 'hoy';
		if (day(ms) === day(now + 86_400_000)) return 'mañana';
		return new Date(ms).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' });
	}

	/** «hasta mañana a las 05:59» once on; «hoy de 14:00 a 23:59», «mañana 09:00 – el jueves 24 06:00» before. */
	function when(w: Warning) {
		if (w.onset <= now) {
			const d = dayName(w.expires);
			return d === 'hoy' ? `hasta las ${hour(w.expires)}` : `hasta ${d} a las ${hour(w.expires)}`;
		}
		const from = dayName(w.onset);
		if (day(w.onset) === day(w.expires)) return `${from} de ${hour(w.onset)} a ${hour(w.expires)}`;
		return `${from} ${hour(w.onset)} – ${dayName(w.expires)} ${hour(w.expires)}`;
	}

	onMount(() => {
		readSeen();
		void load();
		const ask = setInterval(load, ASK_MS);
		// Over while the page is open: gone without asking.
		const tick = setInterval(() => (now = Date.now()), 60_000);
		return () => {
			clearInterval(ask);
			clearInterval(tick);
		};
	});
</script>

{#each showing as w (w.key)}
	<div
		class={[
			'border-b px-4 py-2 text-center',
			w.level === 'rojo'
				? 'border-red-500/50 bg-red-600/20 text-red-100'
				: 'border-orange-500/50 bg-orange-500/15 text-orange-100'
		]}
		role="alert"
	>
		<div class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
			<button
				class="text-base hover:underline"
				aria-expanded={open === w.key}
				onclick={() => (open = open === w.key ? null : w.key)}
			>
				⚠ <strong>Aviso {w.level} por {w.phenomenon.toLowerCase()}</strong>
				· {when(w)}
				<span class="text-sm opacity-80">· {w.zone}</span>
			</button>
			<button
				class={[
					'rounded-md border px-3 py-1 text-sm',
					w.level === 'rojo'
						? 'border-red-400/50 hover:bg-red-500/20'
						: 'border-orange-400/50 hover:bg-orange-500/20'
				]}
				onclick={() => markSeen(w)}>Visto</button
			>
		</div>
		{#if open === w.key}
			<div class="mx-auto mt-2 max-w-2xl space-y-1 text-left text-sm">
				{#if w.description}<p>{w.description}</p>{/if}
				{#if w.instruction}<p class="opacity-80">{w.instruction}</p>{/if}
				<p class="text-xs opacity-70">
					Fuente: <a
						href="https://www.aemet.es/es/eltiempo/prediccion/avisos"
						class="underline"
						target="_blank"
						rel="noreferrer">AEMET</a
					>
				</p>
			</div>
		{/if}
	</div>
{/each}
