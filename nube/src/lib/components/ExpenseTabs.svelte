<script lang="ts">
	import TabIcon from '#lib/components/TabIcon.svelte';
	/**
	 * Dinero's views (#194): a month's expenses, what came in (#384), the analysis of several, the kcal bought (#562), a
	 * search by words and dates, the own tags (#459), what the AI costs (#193) and
	 * each one's bank (#502).
	 */
	let {
		current
	}: {
		current:
			'mes' | 'ingresos' | 'analisis' | 'calorias' | 'busqueda' | 'etiquetas' | 'ia' | 'banco';
	} = $props();

	const TABS = [
		{ id: 'mes', href: '/gastos', label: 'Gastos' },
		{ id: 'ingresos', href: '/gastos/ingresos', label: 'Ingresos' },
		{ id: 'analisis', href: '/gastos/analisis', label: 'Análisis' },
		{ id: 'calorias', href: '/gastos/calorias', label: 'Calorías' },
		{ id: 'busqueda', href: '/gastos/busqueda', label: 'Búsqueda' },
		{ id: 'etiquetas', href: '/gastos/etiquetas', label: 'Etiquetas' },
		{ id: 'ia', href: '/gastos/ia', label: 'IA' },
		{ id: 'banco', href: '/gastos/banco', label: 'Banco' }
	] as const;

	/** The one open, in sight: on a phone the last ones are past the edge. Only sideways. */
	function inSight(tab: HTMLElement, open: boolean) {
		if (!open) return;
		const bar = tab.parentElement!;
		const past = tab.getBoundingClientRect().right - bar.getBoundingClientRect().right;
		if (past > 0) bar.scrollLeft += past;
	}
</script>

<!-- Its line, a shadow inside and not a border: a tab drawn over a border, a pixel below, made a
scrollbar appear (overflow-x-auto scrolls up and down too). -->
<nav class="mb-4 flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0] shadow-zinc-800">
	{#each TABS as t (t.id)}
		<a
			use:inSight={t.id === current}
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
