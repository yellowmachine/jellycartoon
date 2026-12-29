<script lang="ts" module>
	export interface TvLeftProps {
		/** Seconds watched, and all there are. */
		at: number;
		durationSec: number;
	}
</script>

<script lang="ts">
	import { formatRemaining } from 'comun/format.ts';

	/** How far into an episode or a film, in its page of the TV view: a bar, and what is left. */
	let { at, durationSec }: TvLeftProps = $props();
</script>

<p class="flex items-center gap-4 text-xl text-zinc-300">
	<span class="block h-1.5 w-80 overflow-hidden rounded-full bg-white/20">
		<span
			class="block h-full rounded-full bg-amber-400"
			style:width="{Math.min(at / durationSec, 1) * 100}%"
		></span>
	</span>
	Quedan {formatRemaining(Math.max(durationSec - at, 0))}
</p>
