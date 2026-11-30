<script lang="ts">
	import { enhance } from '$app/forms';
	import { localDay } from 'comun/agenda.ts';
	import { secondary } from '#lib/styles.ts';
	import type { FactNow } from '#lib/server/rules.ts';

	/**
	 * «Ahora mismo» (#666): lo que las reglas han deducido y sigue valiendo («Hay ropa tendida»),
	 * de quién y por qué, hasta cuándo, y lo que puede traer hoy: las reglas que lo esperan, a qué
	 * hora y qué harían, calculado como «¿Qué pasaría…?» desde ahora. «Ya está» lo olvida, y lo que
	 * dependía de ello ya no salta. Sin nada, no sale.
	 */
	let { now, tab }: { now: Promise<FactNow[]>; tab: string } = $props();

	const today = localDay();
	const dayText = (day: string) =>
		new Date(`${day}T12:00:00Z`).toLocaleDateString('es-ES', {
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			timeZone: 'UTC'
		});
	const since = (f: FactNow) =>
		f.since.day === today ? `desde las ${f.since.time}` : `desde el ${dayText(f.since.day)}`;
	const until = (f: FactNow) =>
		!f.until
			? 'Vale hasta que se olvide.'
			: f.until === today
				? 'Vale hasta esta noche.'
				: `Vale hasta el ${dayText(f.until)}.`;
	let forgetting = $state<number | null>(null);
</script>

{#await now then facts}
	{#if facts.length}
		<div class="mb-4 rounded-md border border-amber-900/60 bg-amber-950/20 p-3 text-sm">
			<h3 class="mb-2 font-semibold text-amber-300">Ahora mismo</h3>
			<ul class="flex flex-col gap-3">
				{#each facts as f (f.id)}
					<li class="flex items-start gap-3">
						<div class="min-w-0 flex-1">
							<p class="text-zinc-100">
								💡 {f.text}{' '}<span class="text-zinc-400">
									— {since(f)}{f.mine ? '' : ' · de la casa'}</span
								>
							</p>
							<p class="text-xs text-zinc-500">
								{f.because
									? `${f.because.charAt(0).toUpperCase()}${f.because.slice(1)}`
									: 'Deducido'}{f.rule ? ` (regla «${f.rule.replace(/\.$/, '')}»)` : ''}. {until(f)}
							</p>
							{#if f.comes.length}
								<ul class="mt-1 flex flex-col gap-1">
									{#each f.comes as c (`${c.ruleId}-${c.at}`)}
										<li class="text-zinc-300">
											<span class="text-amber-400">→</span>
											{#if c.at}<span class="font-medium">A las {c.at}:</span>{/if}
											{c.said}
										</li>
									{/each}
								</ul>
							{:else}
								<p class="mt-1 text-xs text-zinc-500">Ninguna regla lo espera hoy.</p>
							{/if}
						</div>
						<form
							method="post"
							action="?ver={tab}&/forgetMemory"
							use:enhance={() => {
								forgetting = f.id;
								return async ({ update }) => {
									await update({ reset: false });
									forgetting = null;
								};
							}}
						>
							<input type="hidden" name="id" value={f.id} />
							<button
								class={secondary}
								disabled={forgetting === f.id}
								aria-label="Ya está: olvidar «{f.text}»">Ya está</button
							>
						</form>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
{/await}
