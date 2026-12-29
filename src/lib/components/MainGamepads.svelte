<!--
@component
Which gamepad is player 1 in the house's games: those connected here, live, and the one chosen for
all the games and for each console. In /juegos and, with `tv`, in the TV view, where only what gets
the focus can be used: buttons, not a <select>.
-->
<script lang="ts" module>
	import type { MainGamepad } from 'comun/game-gamepads.ts';

	export interface MainGamepadsProps {
		/** The one for all the games; none, automatic. */
		all: MainGamepad | null;
		/** Each console, with its own if it has one. */
		systems: { id: string; name: string; gamepad: MainGamepad | null }[];
		/** What went wrong with the last one chosen. */
		message?: string;
		/** In the TV view: bigger, for the sofa. */
		tv?: boolean;
	}
</script>

<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { gamepadKey, gamepadName, stickDirections } from 'comun/gamepad.ts';

	let { all, systems, message, tv = false }: MainGamepadsProps = $props();

	interface Connected {
		index: number;
		gamepad: string;
		name: string;
		pressed: boolean;
	}
	let connected = $state.raw<Connected[]>([]);

	onMount(() => {
		// The stick counts once it has been seen at its centre: the Atari joystick's receiver says up
		// and left until then.
		const sticks = new Map<number, ReturnType<typeof stickDirections>>();
		let shown = '[]';
		let frame = requestAnimationFrame(function poll() {
			const now = [];
			for (const pad of navigator.getGamepads()) {
				if (!pad?.connected) continue;
				if (!sticks.has(pad.index)) sticks.set(pad.index, stickDirections(0.6));
				const moved = sticks.get(pad.index)!(pad).length > 0;
				now.push({
					index: pad.index,
					gamepad: gamepadKey(pad.id),
					name: gamepadName(pad.id),
					pressed: moved || pad.buttons.some((b) => b.pressed)
				});
			}
			const text = JSON.stringify(now);
			if (text !== shown) {
				shown = text;
				connected = now;
			}
			frame = requestAnimationFrame(poll);
		});
		return () => cancelAnimationFrame(frame);
	});

	const isHere = (gamepad: string) => connected.some((c) => c.gamepad === gamepad);

	/** Those to choose from: each model connected once, and the one chosen though it is not. */
	function options(own: MainGamepad | null): MainGamepad[] {
		const models = new Map(
			connected.map((c) => [c.gamepad, { gamepad: c.gamepad, name: c.name }] as const)
		);
		if (own && !models.has(own.gamepad)) models.set(own.gamepad, own);
		return [...models.values()];
	}

	/** Where one is being chosen: a console, '' for all of them, null nowhere. */
	let open = $state<string | null>(null);
	let list = $state<HTMLElement>();

	/** Opened, the focus on the one it has now: down from its wide row, it would be the last. */
	async function toggle(id: string) {
		open = open === id ? null : id;
		await tick();
		if (open !== null) list?.querySelector<HTMLElement>('form [aria-current="true"]')?.focus();
	}

	const rows = $derived([
		{ id: '', name: 'Todos los juegos', own: all, without: 'Automático' },
		...systems.map((s) => ({
			id: s.id,
			name: s.name,
			own: s.gamepad,
			without: `Como todos (${all?.name ?? 'Automático'})`
		}))
	]);

	const optionClass = $derived([
		'rounded-lg border-2 text-left transition duration-150 focus-visible:border-lime-300 focus-visible:bg-zinc-700',
		tv ? 'px-6 py-3 text-2xl' : 'px-3 py-1.5 text-sm hover:border-lime-300'
	]);
	const title = $derived(tv ? 'mb-3 text-3xl font-semibold' : 'mb-2 text-lg font-semibold');
	const small = $derived(tv ? 'text-xl' : 'text-sm');
</script>

<p class={['text-zinc-400', tv ? 'mb-8 max-w-5xl' : 'mb-6']}>
	El jugador 1 en los juegos, para toda la casa. Lo es en cuanto pulsa algo, aunque otro mando haya
	empezado antes; hasta entonces juega cualquiera. Se aplica al empezar cada juego.
</p>

{#if message}
	<p class={['mb-4 text-red-400', small]}>{message}</p>
{/if}

<section class={tv ? 'mb-10' : 'mb-8'}>
	<h2 class={title}>Conectados ahora</h2>
	<p class={['mb-3 text-zinc-400', small]}>
		Pulsa un botón de cada mando para que salga aquí: hasta entonces el navegador no lo enseña. Al
		pulsar, se ilumina el suyo.
		{#if tv}Con el mando con el que te mueves por la tele, mejor la cruceta: B vuelve atrás.{/if}
	</p>
	{#if connected.length}
		<ul class="flex flex-wrap gap-3">
			{#each connected as c (c.index)}
				<li
					class={[
						'rounded-xl border-2 transition-colors duration-100',
						tv ? 'px-6 py-4' : 'px-4 py-2',
						c.pressed
							? 'border-lime-300 bg-lime-300 text-zinc-950'
							: 'border-white/10 bg-zinc-900 text-zinc-200'
					]}
				>
					{c.name}
				</li>
			{/each}
		</ul>
	{:else}
		<p class={['text-zinc-500', small]}>Ninguno todavía.</p>
	{/if}
</section>

<section>
	<h2 class={title}>Mando principal</h2>
	<ul
		bind:this={list}
		class="divide-y divide-white/10 rounded-xl border border-white/10 bg-zinc-900"
	>
		{#each rows as row, i (row.id)}
			<li>
				<button
					type="button"
					data-row={row.id}
					data-focus={i === 0 ? true : undefined}
					aria-expanded={open === row.id}
					class={[
						'flex w-full items-center justify-between gap-6 rounded-xl text-left focus-visible:bg-zinc-800',
						tv ? 'px-6 py-4' : 'px-4 py-3 hover:bg-zinc-800'
					]}
					onclick={() => toggle(row.id)}
				>
					<span class="shrink-0">{row.name}</span>
					<span class={['min-w-0 text-right', small, row.own ? 'text-lime-300' : 'text-zinc-500']}>
						{row.own?.name ?? row.without}
						{#if row.own && !isHere(row.own.gamepad)}
							<span class="text-zinc-500">· no conectado</span>
						{/if}
					</span>
				</button>
				{#if open === row.id}
					<form
						method="post"
						action="?/set"
						class={['flex flex-wrap gap-3', tv ? 'px-6 pt-2 pb-6' : 'px-4 pt-1 pb-4']}
						use:enhance={() =>
							async ({ update }) => {
								open = null;
								await update({ reset: false });
								await tick();
								// Its options are gone, and the remote needs the focus somewhere.
								list?.querySelector<HTMLElement>(`[data-row="${row.id}"]`)?.focus();
							}}
					>
						<input type="hidden" name="system" value={row.id} />
						{#each [null, ...options(row.own)] as option (option?.gamepad ?? '')}
							{@const current = (row.own?.gamepad ?? '') === (option?.gamepad ?? '')}
							<button
								name="gamepad"
								value={option ? JSON.stringify(option) : ''}
								aria-current={current}
								class={[
									optionClass,
									current ? 'border-lime-300/60 bg-zinc-800' : 'border-white/10 bg-zinc-800'
								]}
							>
								{option?.name ?? row.without}{#if current}<span class="text-lime-300"> ✓</span>{/if}
								{#if option && !isHere(option.gamepad)}
									<span class="text-zinc-500">· no conectado</span>
								{/if}
							</button>
						{/each}
						{#if !connected.length}
							<p class={['self-center text-zinc-400', small]}>
								Pulsa un botón del mando que quieras elegir.
							</p>
						{/if}
					</form>
				{/if}
			</li>
		{/each}
	</ul>
	<p class={['mt-3 text-zinc-500', small]}>
		Dos mandos del mismo modelo no se distinguen. Uno puede salir como otro distinto según vaya por
		cable, con su receptor o por Bluetooth: elígelo tal como lo vayas a usar.
	</p>
</section>
