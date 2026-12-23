<script lang="ts">
	import { onDestroy } from 'svelte';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from './$types';
	import { section, primary, secondary } from './styles.ts';

	/** Reiniciar la app: qué hay en marcha, confirmar, y esperar a que vuelva. */
	let { tab }: { tab: string } = $props();

	const EVERY_MS = 2000;
	/** Longer than this it is not coming back by itself. */
	const LIMIT_MS = 2 * 60_000;

	let dialog = $state<HTMLDialogElement>();
	let stage = $state<'asking' | 'confirm' | 'restarting' | 'late' | 'done'>('asking');
	let underWay = $state<string[]>([]);
	let problem = $state<string | null>(null);
	/** The run of the app that answered before: another one is it back. */
	let boot = '';
	let timer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(timer));

	async function ask(query = ''): Promise<{ boot: string; underWay: string[] } | null> {
		try {
			const res = await fetch(`/api/reinicio${query}`, {
				cache: 'no-store',
				signal: AbortSignal.timeout(10_000)
			});
			return res.ok ? await res.json() : null;
		} catch {
			return null;
		}
	}

	async function open() {
		clearTimeout(timer);
		problem = null;
		stage = 'asking';
		dialog?.showModal();
		const now = await ask('?en-marcha');
		if (!now) {
			problem = 'La app no contesta. Prueba otra vez en un momento.';
			dialog?.close();
			return;
		}
		boot = now.boot;
		underWay = now.underWay;
		stage = 'confirm';
	}

	const restart: SubmitFunction = () => {
		stage = 'restarting';
		return ({ result }) => {
			if (result.type === 'failure' || result.type === 'redirect') {
				problem =
					result.type === 'failure' && result.data && 'message' in result.data
						? String(result.data.message)
						: 'No se ha podido reiniciar.';
				dialog?.close();
				return;
			}
			// An error here may be the app going down before its answer arrived: the wait tells.
			const since = Date.now();
			timer = setTimeout(async function look() {
				const now = await ask();
				if (now && now.boot !== boot) {
					stage = 'done';
					dialog?.close();
					return;
				}
				if (Date.now() - since > LIMIT_MS) stage = 'late';
				timer = setTimeout(look, EVERY_MS);
			}, EVERY_MS);
		};
	};
</script>

<section class={section} id="reiniciar">
	<h2 class="mb-1 font-semibold">Reiniciar</h2>
	<p class="mb-3 text-sm text-zinc-400">
		Si algo se ha quedado atascado. Tarda menos de un minuto, y no se borra nada.
	</p>
	<button type="button" class={secondary} onclick={open}>Reiniciar la app</button>
	{#if stage === 'done'}
		<p class="mt-3 text-sm text-green-300" role="status">✓ La app se ha reiniciado.</p>
	{:else if problem}
		<p class="mt-3 text-sm text-red-400" role="alert">{problem}</p>
	{/if}
</section>

<dialog
	bind:this={dialog}
	class="m-auto w-[calc(100%-2rem)] max-w-md rounded-md border border-zinc-800 bg-zinc-900 p-6 text-zinc-100 backdrop:bg-zinc-950/80"
	aria-labelledby="restart-title"
	oncancel={(e) => {
		if (stage === 'restarting') e.preventDefault();
	}}
>
	<div aria-live="polite">
		{#if stage === 'restarting'}
			<p id="restart-title" class="mb-2 text-lg font-semibold">Reiniciando…</p>
			<p class="text-sm text-zinc-300">Vuelve en unos segundos. No cierres esta página.</p>
		{:else if stage === 'late'}
			<p id="restart-title" class="mb-2 text-lg font-semibold text-red-400">
				Está tardando más de lo normal
			</p>
			<p class="text-sm text-zinc-300">
				Se sigue esperando. Si no vuelve, apaga y enciende el ordenador donde está instalada.
			</p>
			<button type="button" class={['mt-4', secondary]} onclick={() => dialog?.close()}
				>Cerrar</button
			>
		{:else}
			<p id="restart-title" class="mb-2 text-lg font-semibold">¿Reiniciar la app?</p>
			{#if stage === 'asking'}
				<p class="text-sm text-zinc-400">Mirando qué hay en marcha…</p>
			{:else if underWay.length}
				<p class="text-sm text-zinc-300">Ahora hay cosas en marcha, y pueden cortarse:</p>
				<ul class="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-300">
					{#each underWay as what, i (i)}<li class="break-words">{what}</li>{/each}
				</ul>
			{:else}
				<p class="text-sm text-zinc-300">
					No se ve nada en marcha. Lo que alguien esté viendo en un móvil no se sabe, y puede
					cortarse.
				</p>
			{/if}
			<form
				method="post"
				action="?seccion={tab}&/restart"
				use:enhance={restart}
				class="mt-5 flex justify-end gap-2"
			>
				<button type="button" class={secondary} onclick={() => dialog?.close()}>Cancelar</button>
				<button class={primary} disabled={stage !== 'confirm'}>Reiniciar</button>
			</form>
		{/if}
	</div>
</dialog>
