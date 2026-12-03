<script lang="ts">
	import ShortcutIcon from '#lib/components/ShortcutIcon.svelte';
	import PinIcon from '#lib/components/PinIcon.svelte';
	import { enhance } from '$app/forms';
	import { MAX_SHORTCUT_NAME } from '#lib/shortcuts.ts';
	import { section, select } from '#lib/styles.ts';
	import type { PageData } from './$types';

	/**
	 * Their shortcuts (#691), pinned with the header's pin: renamed, moved and removed here. Each
	 * change saved at once, as «Mi barra».
	 */
	let { data, tab }: { data: PageData; tab: string } = $props();
	const shortcuts = $derived(data.shortcuts ?? []);
	const keep =
		() =>
		async ({ update }: { update: (o: { reset: boolean }) => Promise<void> }) =>
			update({ reset: false });
	const button =
		'rounded-md px-2 py-1 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-30';
</script>

<section class={section} id="accesos-directos">
	<h2 class="mb-1 font-semibold">Accesos directos</h2>
	<p class="mb-3 text-sm text-zinc-400">
		En cualquier página, la chincheta de arriba (<PinIcon class="inline h-4 w-4 align-[-0.2em]" />)
		la ancla en tu página de inicio tal como la estás viendo (con el enchufe o el día que tenga
		elegido). Aquí les cambias el nombre, el orden o los quitas.
	</p>
	{#if shortcuts.length}
		<ul class="flex flex-col gap-2">
			{#each shortcuts as s, i (s.id)}
				<li class="flex items-center gap-2">
					<span class="text-amber-400"><ShortcutIcon shortcut={s} class="h-6 w-6" /></span>
					<form
						method="post"
						action="?seccion={tab}&/renameShortcut"
						use:enhance={keep}
						class="min-w-0 flex-1"
					>
						<input type="hidden" name="id" value={s.id} />
						<input
							name="name"
							value={s.name}
							maxlength={MAX_SHORTCUT_NAME}
							required
							aria-label="Nombre de {s.path}"
							title={s.path}
							onchange={(e) => e.currentTarget.form?.requestSubmit()}
							class="{select} w-full"
						/>
					</form>
					<form method="post" action="?seccion={tab}&/moveShortcut" use:enhance={keep}>
						<input type="hidden" name="id" value={s.id} />
						<button
							name="by"
							value="-1"
							disabled={i === 0}
							title="Antes"
							aria-label="Mover antes"
							class={button}>↑</button
						>
						<button
							name="by"
							value="1"
							disabled={i === shortcuts.length - 1}
							title="Después"
							aria-label="Mover después"
							class={button}>↓</button
						>
					</form>
					<form method="post" action="?seccion={tab}&/removeShortcut" use:enhance={keep}>
						<input type="hidden" name="id" value={s.id} />
						<button title="Quitar" aria-label="Quitar {s.name}" class={button}>✕</button>
					</form>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="text-sm text-zinc-500">Aún no tienes ninguno.</p>
	{/if}
	{#if data.family}
		<form method="post" action="?seccion={tab}&/shortcutBar" use:enhance={keep} class="mt-4">
			<label class="flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					name="shortcutBar"
					checked={data.shortcutBar}
					onchange={(e) => e.currentTarget.form?.requestSubmit()}
					class="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-amber-500"
				/>
				<span>
					También bajo el menú, en todas las páginas
					<span class="block text-xs text-zinc-500"
						>Solo los iconos, en una tira bajo la cabecera: el nombre, al pasar el ratón o al
						mantener pulsado. En el móvil quita un poco de altura a cada página.</span
					>
				</span>
			</label>
		</form>
	{/if}
</section>
