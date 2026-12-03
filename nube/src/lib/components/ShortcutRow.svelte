<script lang="ts">
	import ShortcutIcon from '#lib/components/ShortcutIcon.svelte';
	import type { Shortcut } from '#lib/shortcuts.ts';

	/**
	 * Their shortcuts on the home page (#691): an icon each, with a short word under it, as two of a
	 * section share its icon (Temperatura and Consumo, Energía's). Pinned with the header's 📌;
	 * renamed, ordered and removed in Ajustes → Para mí.
	 */
	let { shortcuts }: { shortcuts: Shortcut[] } = $props();
</script>

{#if shortcuts.length}
	<nav aria-label="Accesos directos" class="mb-6">
		<ul class="flex flex-wrap gap-2">
			{#each shortcuts as s (s.id)}
				<li>
					<a
						href={s.path}
						title={s.name}
						class="flex w-20 flex-col items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 px-1 py-2 text-xs hover:border-amber-500/60"
					>
						<span class="text-amber-400"><ShortcutIcon shortcut={s} class="h-8 w-8" /></span>
						<span class="w-full truncate text-center">{s.name}</span>
					</a>
				</li>
			{/each}
		</ul>
	</nav>
{/if}
