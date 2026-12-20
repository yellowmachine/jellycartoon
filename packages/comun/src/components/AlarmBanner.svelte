<!--
@component
The alarms and timers ringing now (#241), on every page: what and where, and «Parar». Live,
with the Agenda's channel: stopped anywhere (another device, «Alexa» on a satellite), it goes.
With `upcoming` (Seilide's), the alarms about to sound too, from 5 minutes before: counting down,
quieter, with «Esta vez no»; the same height as when it sounds, so that the page does not move.
-->
<script lang="ts">
	import { onMount } from 'svelte';

	interface Ringing {
		id: number;
		label: string;
		where: string;
	}

	interface Soon extends Ringing {
		/** When it sounds (ms). */
		at: number;
	}

	let { upcoming = false }: { upcoming?: boolean } = $props();

	/** Shown this long before it sounds. */
	const SHOW_BEFORE_MS = 5 * 60_000;
	/** Its time passed and not ringing yet (the server looks once a minute): kept this long. */
	const LATE_MS = 2 * 60_000;

	let ringing = $state<Ringing[]>([]);
	let soon = $state<Soon[]>([]);
	let stopping = $state<number | null>(null);
	let now = $state(Date.now());
	let loadedAt = 0;

	async function load() {
		loadedAt = Date.now();
		const [res, next] = await Promise.all([
			fetch('/api/avisos/sonando').catch(() => null),
			upcoming ? fetch('/api/avisos/pronto').catch(() => null) : null
		]);
		if (res?.ok) ringing = await res.json();
		if (next?.ok) soon = await next.json();
	}

	const showing = $derived(
		soon.filter(
			(a) =>
				a.at - now <= SHOW_BEFORE_MS && now - a.at < LATE_MS && !ringing.some((r) => r.id === a.id)
		)
	);

	function left(at: number) {
		const s = Math.max(0, Math.ceil((at - now) / 1000));
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	}

	async function skip(id: number) {
		stopping = id;
		await fetch(`/api/avisos/${id}/saltar`, { method: 'POST' }).catch(() => {});
		await load();
		stopping = null;
	}

	async function stop(id: number) {
		stopping = id;
		await fetch(`/api/avisos/${id}/parar`, { method: 'POST' }).catch(() => {});
		await load();
		stopping = null;
	}

	onMount(() => {
		void load();
		const events = new EventSource('/api/avisos/events');
		events.onmessage = () => void load();
		if (!upcoming) return () => events.close();
		// The next hour's, asked again every 10 minutes; and every 5 seconds once one's time has
		// come, until it rings.
		const tick = setInterval(() => {
			now = Date.now();
			const late = showing.some((a) => a.at <= now);
			if (now - loadedAt > (late ? 5_000 : 10 * 60_000)) void load();
		}, 1000);
		return () => {
			events.close();
			clearInterval(tick);
		};
	});
</script>

<!-- Under the bar (--header-h, its layout's), in view however far down the page is. -->
{#if ringing.length || showing.length}
	<div class="sticky z-[9] bg-zinc-950" style:top="var(--header-h, 0px)">
		{#each ringing as alarm (alarm.id)}
			<div
				class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-center text-amber-200"
				role="alert"
			>
				<span class="text-base"
					>⏰ Suena: <strong>{alarm.label}</strong>
					<span class="text-sm text-amber-300/80">({alarm.where})</span></span
				>
				<button
					class="rounded-md bg-amber-500 px-4 py-1.5 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
					disabled={stopping === alarm.id}
					onclick={() => stop(alarm.id)}>{stopping === alarm.id ? 'Parando…' : 'Parar'}</button
				>
			</div>
		{/each}
		{#each showing as alarm (alarm.id)}
			<!-- Before it sounds: quieter than ringing, as tall (the same text and button). -->
			<div
				class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-zinc-700 bg-zinc-900 px-4 py-2 text-center text-zinc-200"
				role="status"
			>
				<span class="text-base"
					>⏰ <strong>{alarm.label}</strong>
					{alarm.at > now ? 'en' : ''}
					<span class="tabular-nums">{alarm.at > now ? left(alarm.at) : 'va a sonar'}</span>
					<span class="text-sm text-zinc-400">({alarm.where})</span></span
				>
				{#if alarm.at > now}
					<button
						class="rounded-md border border-zinc-600 px-4 py-1.5 hover:bg-zinc-800 disabled:opacity-50"
						disabled={stopping === alarm.id}
						onclick={() => skip(alarm.id)}
						>{stopping === alarm.id ? 'Quitando…' : 'Esta vez no'}</button
					>
				{:else}
					<!-- Its time passed: it is the house's now, to ring it; a button would skip tomorrow's. -->
					<span class="invisible px-4 py-1.5" aria-hidden="true">Esta vez no</span>
				{/if}
			</div>
		{/each}
	</div>
{/if}
