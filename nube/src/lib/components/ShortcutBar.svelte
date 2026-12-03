<script lang="ts">
	import ShortcutIcon from '#lib/components/ShortcutIcon.svelte';
	import type { Shortcut } from '#lib/shortcuts.ts';
	import { page } from '$app/state';

	/**
	 * Their shortcuts under the header, on every page (#691, phase 2), if they turned it on (Ajustes →
	 * Para mí): icons only, sliding sideways if there are many. The name, on hovering (`title`) or on
	 * holding a finger on it: a phone shows a link's address there, not its name, so the bar shows
	 * the name itself and that touch does not open it.
	 */
	let { shortcuts }: { shortcuts: Shortcut[] } = $props();

	const here = $derived(page.url.pathname + page.url.search);
	/** The one of this page: as pinned, or else the one of its path (Consumo, another day). */
	const current = $derived(
		shortcuts.find((s) => s.path === here) ??
			shortcuts.find((s) => s.path.split('?')[0] === page.url.pathname) ??
			null
	);

	const HOLD_MS = 500;
	let held = $state<number | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;
	/** A finger held long enough: its name shown, and the click that follows not followed. */
	let swallow = false;

	function press(e: PointerEvent, id: number) {
		if (e.pointerType === 'mouse') return;
		swallow = false;
		clearTimeout(timer);
		timer = setTimeout(() => {
			held = id;
			swallow = true;
			setTimeout(() => {
				if (held === id) held = null;
			}, 1800);
		}, HOLD_MS);
	}
	const release = () => clearTimeout(timer);
</script>

{#if shortcuts.length}
	<nav aria-label="Accesos directos" class="mx-auto max-w-6xl px-4">
		<ul class="flex [scrollbar-width:none] gap-1 overflow-x-auto pb-1">
			{#each shortcuts as s (s.id)}
				<li class="relative shrink-0">
					<a
						href={s.path}
						title={s.name}
						aria-label={s.name}
						aria-current={current?.id === s.id ? 'page' : undefined}
						draggable="false"
						style="-webkit-touch-callout: none"
						class={[
							'flex h-9 w-9 items-center justify-center rounded-md select-none hover:bg-zinc-800 hover:text-white',
							current?.id === s.id ? 'text-amber-400' : 'text-zinc-400'
						]}
						onpointerdown={(e) => press(e, s.id)}
						onpointerup={release}
						onpointercancel={release}
						onpointerleave={release}
						oncontextmenu={(e) => e.preventDefault()}
						onclick={(e) => {
							if (!swallow) return;
							swallow = false;
							e.preventDefault();
						}}
					>
						<ShortcutIcon shortcut={s} class="h-6 w-6" />
					</a>
				</li>
			{/each}
		</ul>
		{#if held !== null}
			{@const shown = shortcuts.find((s) => s.id === held)}
			{#if shown}
				<p role="status" class="pb-1 text-center text-xs text-zinc-300">{shown.name}</p>
			{/if}
		{/if}
	</nav>
{/if}
