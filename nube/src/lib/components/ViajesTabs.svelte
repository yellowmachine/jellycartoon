<script lang="ts">
	import TabIcon from '#lib/components/TabIcon.svelte';
	/** Viajes' views: the trips still to come, with the places and routes; and those made. */
	let { current }: { current: 'proximos' | 'hechos' } = $props();

	const TABS = [
		{ id: 'proximos', href: '/viajes', label: 'Próximos' },
		{ id: 'hechos', href: '/viajes/hechos', label: 'Hechos' }
	] as const;
</script>

<!-- Its line, a shadow inside and not a border, as AgendaTabs. -->
<nav class="mb-4 flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0] shadow-zinc-800">
	{#each TABS as t (t.id)}
		<a
			href={t.href}
			aria-current={t.id === current ? 'page' : undefined}
			class={[
				'flex shrink-0 items-center gap-1.5 border-b-2 px-4 py-2 text-sm',
				t.id === current
					? 'border-amber-500 font-semibold text-white'
					: 'border-transparent text-zinc-400 hover:text-white'
			]}><TabIcon href={t.href} />{t.label}</a
		>
	{/each}
</nav>
