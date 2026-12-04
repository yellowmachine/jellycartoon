<script lang="ts">
	/**
	 * A part-of-a-whole ring (Energía → Consumo): each slice its colour, the whole in the middle;
	 * with one lit (hovering it or its row beside), its name and share instead. `lit` is shared with
	 * the list beside it, which carries the figures and the keyboard: the ring is only a picture.
	 */
	let {
		slices,
		center,
		label,
		lit = $bindable(null),
		size = 160
	}: {
		slices: { id: string; name: string; color: string; wh: number }[];
		/** What the middle says with nothing lit: the whole. */
		center: string;
		/** What it shows, for a screen reader. */
		label: string;
		lit?: string | null;
		size?: number;
	} = $props();

	const R = 40;
	const WIDTH = 16;
	/** A sliver of background between slices, in hundredths of the ring. */
	const GAP = 0.6;

	const total = $derived(slices.reduce((sum, x) => sum + x.wh, 0));
	/** Each slice's share and where it starts, both in hundredths; only those with something. */
	const arcs = $derived.by(() => {
		let start = 0;
		return slices
			.filter((x) => x.wh > 0)
			.map((x) => {
				const pct = total ? (x.wh / total) * 100 : 0;
				const arc = { ...x, pct, start };
				start += pct;
				return arc;
			});
	});
	const gap = $derived(arcs.length > 1 ? GAP : 0);
	const shown = $derived(arcs.find((x) => x.id === lit));
	const pctText = (pct: number) => `${pct < 1 && pct > 0 ? '<1' : Math.round(pct)} %`;
</script>

<div class="relative shrink-0" style:width="{size}px" style:height="{size}px">
	<svg
		viewBox="0 0 100 100"
		width={size}
		height={size}
		role="img"
		aria-label="{label}: {arcs.map((x) => `${x.name} ${pctText(x.pct)}`).join(', ')}"
		class="block -rotate-90 select-none"
		onpointerleave={() => (lit = null)}
	>
		{#each arcs as x (x.id)}
			<circle
				cx="50"
				cy="50"
				r={R}
				fill="none"
				pathLength="100"
				stroke={x.color}
				stroke-width={shown?.id === x.id ? WIDTH + 4 : WIDTH}
				stroke-dasharray="{Math.max(x.pct - gap, 0.01)} {100 - Math.max(x.pct - gap, 0.01)}"
				stroke-dashoffset={-x.start}
				opacity={shown && shown.id !== x.id ? 0.45 : 1}
				class="cursor-pointer transition-[stroke-width,opacity] duration-150"
				role="presentation"
				onpointerenter={() => (lit = x.id)}
				onclick={() => (lit = lit === x.id ? null : x.id)}
			/>
		{/each}
	</svg>
	<div
		class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-9 text-center text-xs leading-tight"
		aria-hidden="true"
	>
		{#if shown}
			<span class="line-clamp-2 text-zinc-300">{shown.name}</span>
			<span class="text-base font-semibold text-white tabular-nums">{pctText(shown.pct)}</span>
		{:else}
			<span class="font-semibold whitespace-pre-line text-white tabular-nums">{center}</span>
		{/if}
	</div>
</div>
