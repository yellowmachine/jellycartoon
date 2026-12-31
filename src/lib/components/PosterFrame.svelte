<!--
@component
What a film without a poster shows in its place, over its frame: its title, large.
-->
<script lang="ts">
	let { title, tv = false }: { title: string; tv?: boolean } = $props();
</script>

<span
	class={[
		'absolute inset-0 flex items-end bg-gradient-to-t from-zinc-950/90 via-zinc-950/30 to-transparent',
		tv ? 'p-5' : 'p-2'
	]}
	aria-hidden="true"
>
	<span
		class={[
			'line-clamp-4 font-bold break-words text-white',
			tv ? 'text-3xl' : 'text-sm sm:text-lg'
		]}>{title}</span
	>
</span>
