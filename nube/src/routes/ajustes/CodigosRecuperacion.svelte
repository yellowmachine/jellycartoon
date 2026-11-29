<script lang="ts">
	/**
	 * The recovery codes of the second step (#657), shown once: to copy them or to save them as a
	 * file. The file is made here, in the browser; the codes are not sent anywhere again.
	 */
	let { codes }: { codes: string[] } = $props();

	let copied = $state(false);

	const text = () =>
		[
			'Seilide: códigos de recuperación de la verificación en dos pasos',
			`Generados el ${new Date().toLocaleString('es-ES')}. Cada uno vale una sola vez.`,
			'',
			...codes
		].join('\n') + '\n';

	async function copy() {
		await navigator.clipboard.writeText(codes.join('\n'));
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}

	function download() {
		const url = URL.createObjectURL(new Blob([text()], { type: 'text/plain;charset=utf-8' }));
		const a = document.createElement('a');
		a.href = url;
		a.download = `seilide-codigos-recuperacion-${new Date().toISOString().slice(0, 10)}.txt`;
		document.body.append(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
	}

	const button = 'rounded-lg border border-zinc-600 px-3 py-1.5 text-sm hover:bg-zinc-800';
</script>

<ul class="mb-2 grid grid-cols-2 gap-1 font-mono text-sm text-amber-300 select-all">
	{#each codes as code (code)}<li>{code}</li>{/each}
</ul>
<div class="mb-4 flex flex-wrap gap-2">
	<button type="button" class={button} onclick={copy}>{copied ? '✓ Copiados' : 'Copiar'}</button>
	<button type="button" class={button} onclick={download}>Descargar (.txt)</button>
</div>
