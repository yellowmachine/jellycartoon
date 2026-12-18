<script lang="ts">
	import Guardado from 'comun/components/Guardado.svelte';
	import { enhance } from '$app/forms';
	import {
		DEFAULT_FILLERS_IN,
		DEFAULT_SEARCHING_IN,
		DEFAULT_GREETINGS,
		DEFAULT_TONE,
		MAX_FILLER_CHARS,
		MAX_TONE_CHARS,
		per100Text,
		satelliteVoiceModel,
		voicesFor,
		type VoiceLanguage
	} from 'comun/ai-voice.ts';
	import { answeredLanguages } from '#lib/satellite-language.ts';
	import { WAKE_WORDS, type WakeWordModel } from 'comun/wake-words.ts';
	import { assistantName, MAX_ASSISTANT_NAME } from '#lib/mensajes/mention.ts';
	import { onDestroy } from 'svelte';
	import { primary, secondary, select } from '#lib/styles.ts';
	import type { PageData, ActionData } from './$types';

	/**
	 * Cómo hablan los satélites que sirve Seilide (#296): una voz (las rápidas o las de Gemini, #347), cómo dice las cosas
	 * (acento, ánimo) y las frases que dice mientras piensa la IA. «Probar» la oye aquí, antes de
	 * guardar. Y cómo van las frases (#301): grabándose, listas o con su problema. «Al oír la
	 * palabra»: en vez del pitido, una frase («¿Sí?»), que graba cada satélite. Y la palabra que los
	 * despierta, la misma para todos, también para los móviles y las tablets. Con satélites que
	 * contestan en otros idiomas (#647), una voz y unas frases para cada uno, entre las que lo hablan.
	 */
	let { data, form, tab }: { data: PageData; form: ActionData; tab: string } = $props();

	let formEl = $state<HTMLFormElement>();
	/** Those some satellite answers in, Spanish first: each its voice. */
	const languages = $derived(answeredLanguages(data.satellites?.own ?? []));
	const several = $derived(languages.length > 1);
	/** The one picked in each, saved or not: whether «Cómo habla» counts, and its price. */
	let picked = $derived<Record<VoiceLanguage, string>>({
		es: data.satelliteVoice?.voice ?? '',
		en: data.satelliteVoice?.others.en.voice ?? '',
		fr: data.satelliteVoice?.others.fr.voice ?? '',
		it: data.satelliteVoice?.others.it.voice ?? ''
	});
	let greet = $derived(data.satelliteVoice?.greet ?? false);
	/** The family's word, as chosen now: the name's placeholder follows it (#690). */
	let word = $derived<string>(data.satelliteVoice?.wakeWord ?? '');
	const takesTone = $derived(satelliteVoiceModel(picked.es).tone);
	let trying = $state<VoiceLanguage | null>(null);
	let problem = $state<string | null>(null);

	const IN: Record<VoiceLanguage, string> = {
		es: 'En español',
		en: 'En inglés',
		fr: 'En francés',
		it: 'En italiano'
	};
	/** What «Probar» says, in each. */
	const TRY: Record<VoiceLanguage, string> = {
		es: 'Hola, soy la voz de los satélites. ¿Pongo un temporizador de media hora?',
		en: "Hi, I'm the satellites' voice. Shall I set a half-hour timer?",
		fr: 'Bonjour, je suis la voix des satellites. Je mets un minuteur de trente minutes ?',
		it: "Ciao, sono la voce dei satelliti. Metto un timer di mezz'ora?"
	};
	const fillersOf = (l: VoiceLanguage) =>
		(l === 'es' ? data.satelliteVoice?.fillers : data.satelliteVoice?.others[l].fillers) ?? [];
	const searchingOf = (l: VoiceLanguage) =>
		(l === 'es' ? data.satelliteVoice?.searching : data.satelliteVoice?.others[l].searching) ?? [];

	/** As phrasesState (satellite-voice.ts) says. */
	type Phrase = {
		text: string;
		state: 'ready' | 'recording' | 'failed' | 'missing';
		problem: string | null;
	};
	let byLanguage = $state<{ language: VoiceLanguage; phrases: Phrase[] }[] | null>(null);
	let polling: ReturnType<typeof setTimeout> | undefined;
	const phrases = $derived(byLanguage?.flatMap((l) => l.phrases) ?? null);
	const ready = $derived(phrases?.filter((p) => p.state === 'ready').length ?? 0);
	const recording = $derived(phrases?.some((p) => p.state === 'recording') ?? false);
	const failedOnes = $derived(phrases?.filter((p) => p.state === 'failed') ?? []);
	const missing = $derived(phrases?.some((p) => p.state === 'missing') ?? false);

	/** How they are; again in a moment while one is being recorded. */
	async function look(res?: Promise<Response>) {
		clearTimeout(polling);
		const answer = await (res ?? fetch('/api/ajustes/voz-satelite/frases')).catch(() => null);
		if (!answer?.ok) return;
		byLanguage = await answer.json();
		if (recording) polling = setTimeout(() => void look(), 2000);
	}

	function recordAgain() {
		void look(fetch('/api/ajustes/voz-satelite/frases', { method: 'POST' }));
	}

	$effect(() => {
		// Once on opening, and after each save.
		void form;
		if (data.satelliteVoice) void look();
	});
	onDestroy(() => clearTimeout(polling));

	async function tryIt(language: VoiceLanguage) {
		trying = language;
		problem = null;
		// As it is written now, not yet saved.
		const values = new FormData(formEl);
		const res = await fetch('/api/ajustes/voz-satelite', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				language,
				voice: values.get(language === 'es' ? 'voice' : `voice-${language}`),
				tone: values.get('tone'),
				text: TRY[language]
			})
		}).catch(() => null);
		trying = null;
		if (!res?.ok) {
			problem = (await res?.json().catch(() => null))?.message ?? 'Sin conexión';
			return;
		}
		const url = URL.createObjectURL(await res.blob());
		const audio = new Audio(url);
		audio.onended = () => URL.revokeObjectURL(url);
		void audio.play();
	}
</script>

{#if data.satelliteVoice}
	<!-- Inside «Satélites de voz» (Satelites.svelte): one section for them. -->
	<div id="voz-satelites" class="mt-6 border-t border-zinc-800 pt-4">
		<h3 class="mb-1 font-semibold">Su voz</h3>
		<p class="mb-3 text-sm text-zinc-400">
			Cómo contestan los satélites: una voz para cada idioma en que contestan, con la clave de IA de
			la familia, y cómo dice las cosas. Las rápidas dicen la respuesta en menos de un segundo; las
			de Gemini tardan uno o dos, pero hacen caso a «Cómo habla». Cada idioma ofrece las voces que
			lo hablan bien.
		</p>
		<form
			method="post"
			action="?seccion={tab}&/saveSatelliteVoice"
			use:enhance={() =>
				async ({ update }) =>
					update({ reset: false })}
			class="flex flex-col gap-3 text-sm"
			bind:this={formEl}
		>
			{#each languages as l (l)}
				{@const name = l === 'es' ? 'voice' : `voice-${l}`}
				{@const offered = voicesFor(l)}
				<div class="flex flex-col gap-3 {several ? 'rounded border border-zinc-800 p-3' : ''}">
					{#if several}<h4 class="font-medium text-zinc-200">{IN[l]}</h4>{/if}
					<div class="flex flex-wrap items-center gap-2 text-zinc-300">
						<label class="flex flex-wrap items-center gap-2">
							Voz
							<select
								{name}
								class={select}
								bind:value={() => picked[l], (v) => (picked = { ...picked, [l]: v })}
							>
								<optgroup label="Rápidas (contestan en menos de un segundo)">
									{#each offered.filter((v) => v.fast) as v (v.id)}
										<option value={v.id}>{v.label} · {per100Text(v.per100)} cada 100</option>
									{/each}
								</optgroup>
								<optgroup
									label="Gemini ({l === 'es' ? 'con «Cómo habla»; ' : ''}uno o dos segundos)"
								>
									{#each offered.filter((v) => !v.fast) as v (v.id)}
										<option value={v.id}>{v.label} · {per100Text(v.per100)} cada 100</option>
									{/each}
								</optgroup>
							</select>
						</label>
						<button
							type="button"
							class={secondary}
							onclick={() => tryIt(l)}
							disabled={trying !== null}
						>
							{trying === l ? 'Diciéndolo…' : '▶ Probar'}
						</button>
					</div>
					<p class="-mt-1 text-xs text-zinc-500">
						Unos {per100Text(satelliteVoiceModel(picked[l]).per100)} cada 100 respuestas de las normales
						(las largas, como el tiempo, hasta tres veces más), de la clave de IA de la familia. Las frases
						de espera se graban una vez.
					</p>
					{#if l === 'es'}
						<label class="flex flex-col gap-1 text-zinc-300">
							Cómo habla (si quieres)
							<textarea
								name="tone"
								rows="3"
								maxlength={MAX_TONE_CHARS}
								value={data.satelliteVoice.tone === DEFAULT_TONE ? '' : data.satelliteVoice.tone}
								placeholder={DEFAULT_TONE}
								readonly={!takesTone}
								class="{select} w-full {takesTone ? '' : 'opacity-50'}"></textarea>
							<span class="text-xs text-zinc-500"
								>{takesTone
									? 'Vacío: como pone ahí, con acento de Buenos Aires.'
									: 'Esta voz no lo usa: habla con su propio acento. Solo las de Gemini.'}{several
									? ' Solo en español.'
									: ''}</span
							>
						</label>
					{/if}
					<label class="flex flex-col gap-1 text-zinc-300">
						Mientras piensa, una de estas (una por línea)
						<textarea
							name={l === 'es' ? 'fillers' : `fillers-${l}`}
							rows="5"
							value={fillersOf(l).join('\n')}
							placeholder={DEFAULT_FILLERS_IN[l].join('\n')}
							class="{select} w-full"></textarea>
						<span class="text-xs text-zinc-500"
							>Cortas, de hasta {MAX_FILLER_CHARS} letras: se dicen si la IA tarda. Vacío, las de siempre.
							Se graban al guardar; una que aún no está grabada no se dice.</span
						>
					</label>
					<label class="flex flex-col gap-1 text-zinc-300">
						Mientras busca, una de estas (una por línea)
						<textarea
							name={l === 'es' ? 'searching' : `searching-${l}`}
							rows="4"
							value={searchingOf(l).join('\n')}
							placeholder={DEFAULT_SEARCHING_IN[l].join('\n')}
							class="{select} w-full"></textarea>
						<span class="text-xs text-zinc-500"
							>En vez de las de arriba, cuando mira algo en las fuentes de la familia o en internet,
							que tarda más: así se sabe por qué espera. Vacío, las de siempre.</span
						>
					</label>
				</div>
			{/each}
			<label class="flex flex-col gap-1 text-zinc-300">
				Palabra que los despierta
				<select name="wakeWord" class="{select} w-full" bind:value={word}>
					<option value="">La que tenga cada aparato</option>
					{#each Object.entries(WAKE_WORDS) as [model, label] (model)}
						<option value={model}>{label}</option>
					{/each}
				</select>
				<span class="text-xs text-zinc-500"
					>La misma para los satélites, los móviles y las tablets de la familia: los satélites
					cambian en unos segundos; un móvil o una tablet abiertos, al recargar. Cada aparato sigue
					decidiendo si escucha. Si dos oyen la misma orden, solo la hace uno.</span
				>
			</label>
			<label class="flex flex-col gap-1 text-zinc-300">
				Nombre del asistente
				<input
					name="name"
					value={data.satelliteVoice.name}
					maxlength={MAX_ASSISTANT_NAME}
					placeholder={word ? assistantName(word as WakeWordModel) : 'Sin nombre'}
					autocomplete="off"
					class="{select} w-full"
				/>
				<span class="text-xs text-zinc-500"
					>Si lo nombran, sabe que le hablan a él; en Mensajes se le llama con «@» y este nombre.
					Vacío, el de la palabra.</span
				>
			</label>
			<label class="flex items-center gap-2 text-zinc-300">
				<input type="checkbox" name="greet" bind:checked={greet} />
				Al oír la palabra, contesta con una frase en vez del pitido
			</label>
			{#if greet}
				<label class="-mt-1 flex flex-col gap-1 text-zinc-300">
					Una de estas (una por línea)
					<textarea
						name="greetings"
						rows="3"
						value={data.satelliteVoice.greetings.join('\n')}
						placeholder={DEFAULT_GREETINGS.join('\n')}
						class="{select} w-full"></textarea>
					<span class="text-xs text-zinc-500"
						>Muy cortas: si ya estás hablando tras la palabra, no la dice. Sin el pitido de
						«enviado». Vacío, las de siempre. Cada satélite las graba al guardar; mientras, el
						pitido. Solo en los satélites que quitan el eco (un reSpeaker XVF3800 con su
						referencia), que te siguen oyendo mientras la dicen; los demás pitan.</span
					>
				</label>
			{:else}
				<input type="hidden" name="greetings" value={data.satelliteVoice.greetings.join('\n')} />
			{/if}
			{#if phrases?.length}
				<div class="-mt-1 flex flex-col gap-1">
					<span class="text-xs" aria-live="polite">
						{#if recording}
							<span class="text-zinc-400">Grabando las frases… {ready} de {phrases.length}</span>
						{:else if ready === phrases.length}
							<span class="text-emerald-400">✓ Frases listas</span>
						{:else if !failedOnes.length && missing}
							<span class="text-zinc-400">Faltan {phrases.length - ready} por grabar</span>
						{/if}
					</span>
					{#each failedOnes as p, i (i)}
						<span class="text-xs text-red-400">No se pudo grabar «{p.text}»: {p.problem}</span>
					{/each}
					{#if !recording && ready < phrases.length}
						<button type="button" class="{secondary} self-start" onclick={recordAgain}>
							{failedOnes.length ? 'Grabar otra vez' : 'Grabar'}
						</button>
					{/if}
				</div>
			{/if}
			<div class="flex flex-wrap items-center gap-3">
				<button class={primary}>Guardar</button>
				{#if form && 'saved' in form && form.saved === 'satelliteVoice'}
					<Guardado class="text-amber-400">✓ Guardado</Guardado>
				{/if}
			</div>
			{#if problem}
				<p class="text-sm text-red-400">{problem}</p>
			{/if}
			{#if form && 'satelliteVoiceProblem' in form}
				<p class="text-sm text-red-400">{form.satelliteVoiceProblem}</p>
			{/if}
		</form>
	</div>
{/if}
