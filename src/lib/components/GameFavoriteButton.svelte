<!--
@component
«Favorito» on a game's page, in the browser and in the TV view: for the person, and at once.
-->
<script lang="ts" module>
	export interface GameFavoriteButtonProps {
		/** The game's row. */
		gameId: number;
		/** Whether it is one now. */
		favorite: boolean;
		/** Classes for the button. */
		class?: string;
	}
</script>

<script lang="ts">
	let { gameId, favorite, class: className }: GameFavoriteButtonProps = $props();

	/** Changed here at once; the page's own again when it is read again. */
	let on = $derived(favorite);
	let failed = $state(false);
	/** Not `disabled`: that would take the focus away from the remote while it is saved. */
	let busy = false;

	async function toggle() {
		if (busy) return;
		busy = true;
		const [id, wanted] = [gameId, !on];
		on = wanted;
		failed = false;
		const res = await fetch(`/api/juegos/favorito/${id}`, {
			method: wanted ? 'PUT' : 'DELETE'
		}).catch(() => null);
		busy = false;
		// Another version may be open by now.
		if (res?.ok || id !== gameId) return;
		on = !wanted;
		failed = true;
	}
</script>

<button type="button" onclick={toggle} aria-pressed={on} class={className}>
	<svg
		viewBox="0 0 24 24"
		fill={on ? 'currentColor' : 'none'}
		stroke="currentColor"
		stroke-width="2"
		stroke-linejoin="round"
		aria-hidden="true"
		class={['h-[1.2em] w-[1.2em] shrink-0', on && 'text-amber-300']}
	>
		<path d="m12 2.5 2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.5l-5.9 3.2 1.2-6.6L2.5 9.5l6.6-.9z" />
	</svg>
	Favorito
</button>
{#if failed}
	<p role="alert" class="mt-2 text-red-300">No se pudo guardar.</p>
{/if}
