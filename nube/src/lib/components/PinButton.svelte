<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import PinIcon from '#lib/components/PinIcon.svelte';
	import { page } from '$app/state';
	import { nameFromTitle, pinnablePath, pinnedAt, type Shortcut } from '#lib/shortcuts.ts';

	/**
	 * The header's pin (#691): this page, as it is showing it (its query too), pinned to the home page
	 * or unpinned. Filled, already there. Not on pages that are not a place to come back to.
	 */
	const path = $derived(pinnablePath(page.url.pathname + page.url.search));
	const pinned = $derived(path ? pinnedAt<Shortcut>(page.data.shortcuts ?? [], path) : null);
	let busy = $state(false);
	let problem = $state<string | null>(null);
	// Another page, its own state: what went wrong on the last one is not said here.
	$effect(() => {
		void path;
		problem = null;
	});

	async function toggle() {
		if (!path || busy) return;
		busy = true;
		problem = null;
		try {
			const res = pinned
				? await fetch('/api/accesos', {
						method: 'DELETE',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify({ id: pinned.id })
					})
				: await fetch('/api/accesos', {
						method: 'POST',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify({ path, name: nameFromTitle(document.title, path) })
					});
			if (!res.ok) {
				const body = (await res.json().catch(() => null)) as { message?: string } | null;
				problem = body?.message ?? 'No se ha podido';
				return;
			}
			await invalidateAll();
		} catch {
			problem = 'Sin conexión';
		} finally {
			busy = false;
		}
	}

	const label = $derived(
		problem ??
			(pinned ? `En Inicio como «${pinned.name}» · Quitar` : 'Anclar esta página en Inicio')
	);
</script>

{#if path}
	<button
		type="button"
		title={label}
		aria-label={pinned ? 'Quitar de Inicio' : 'Anclar en Inicio'}
		aria-pressed={Boolean(pinned)}
		disabled={busy}
		onclick={toggle}
		class={[
			'shrink-0 rounded-md p-1 hover:bg-zinc-800 hover:text-white disabled:opacity-50',
			problem ? 'text-red-400' : pinned ? 'text-amber-400' : 'text-zinc-400'
		]}
	>
		<PinIcon filled={Boolean(pinned)} />
	</button>
{/if}
