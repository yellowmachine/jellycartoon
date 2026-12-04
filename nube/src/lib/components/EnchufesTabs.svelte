<script lang="ts">
	import TabIcon from '#lib/components/TabIcon.svelte';
	/**
	 * Energía's views (#396, #508, #513): the plugs, what they use, the temperature, what is to come,
	 * and what the light bills would have been with another tariff (#232).
	 */
	let {
		current
	}: { current: 'enchufes' | 'consumo' | 'temperatura' | 'prevision' | 'simulacion' } = $props();

	const TABS = [
		{ id: 'enchufes', href: '/enchufes', label: 'Enchufes' },
		{ id: 'consumo', href: '/enchufes/consumo', label: 'Consumo' },
		{ id: 'temperatura', href: '/enchufes/temperatura', label: 'Temperatura' },
		{ id: 'prevision', href: '/enchufes/prevision', label: 'Previsión' },
		{ id: 'simulacion', href: '/enchufes/simulacion', label: 'Simulación' }
	] as const;

	/** The one open, in sight: on a phone the last ones are past the edge. Only sideways. */
	function inSight(tab: HTMLElement, open: boolean) {
		if (!open) return;
		const bar = tab.parentElement!;
		const past = tab.getBoundingClientRect().right - bar.getBoundingClientRect().right;
		if (past > 0) bar.scrollLeft += past;
	}
</script>

<!-- Its line, a shadow inside and not a border, as AgendaTabs. -->
<nav class="mb-4 flex gap-0 overflow-x-auto shadow-[inset_0_-1px_0] shadow-zinc-800 sm:gap-1">
	{#each TABS as t (t.id)}
		<a
			use:inSight={t.id === current}
			href={t.href}
			aria-current={t.id === current ? 'page' : undefined}
			class={[
				'flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2 text-sm sm:px-4',
				t.id === current
					? 'border-amber-500 font-semibold text-white'
					: 'border-transparent text-zinc-400 hover:text-white'
			]}><TabIcon href={t.href} />{t.label}</a
		>
	{/each}
</nav>
