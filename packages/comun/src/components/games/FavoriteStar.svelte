<!--
@component
The star of a favourite game, in a corner of its picture: only to see it, it is marked on its page.
In a box with `relative`.
-->
<script lang="ts" module>
	export interface FavoriteStarProps {
		/** Classes for its corner and its size. */
		class?: string;
	}
</script>

<script lang="ts">
	let { class: className }: FavoriteStarProps = $props();
</script>

<span
	role="img"
	aria-label="Favorito"
	class={[
		'pointer-events-none absolute flex items-center justify-center rounded-full bg-zinc-950/80 text-amber-300',
		className
	]}
>
	<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" class="h-3/5 w-3/5">
		<path d="m12 2.5 2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.5l-5.9 3.2 1.2-6.6L2.5 9.5l6.6-.9z" />
	</svg>
</span>
