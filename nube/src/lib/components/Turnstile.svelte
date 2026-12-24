<script lang="ts" module>
	type Api = {
		render(where: HTMLElement, options: Record<string, unknown>): string;
		reset(id: string): void;
		remove(id: string): void;
	};

	const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
	let loading: Promise<Api> | undefined;

	/** Cloudflare's script, once for the whole app; after failing, tried again the next time. */
	const load = () =>
		(loading ??= new Promise<Api>((ok, no) => {
			const script = document.createElement('script');
			const failed = () => {
				script.remove();
				loading = undefined;
				no(new Error('Turnstile no se ha cargado'));
			};
			script.src = SCRIPT;
			script.async = true;
			script.onload = () => {
				const api = (window as { turnstile?: Api }).turnstile;
				if (api) ok(api);
				else failed();
			};
			script.onerror = failed;
			document.head.append(script);
		}));
</script>

<script lang="ts">
	import type { Attachment } from 'svelte/attachments';

	/**
	 * Cloudflare Turnstile inside a <form>, where it leaves its token in a hidden field for the
	 * server (turnstile.ts). Its script is only asked for when the form is about to be seen: until
	 * then, Cloudflare knows nothing of who visits the page.
	 */
	let {
		siteKey,
		onready
	}: {
		siteKey: string;
		/** Whether there is a token, each time it changes: without one, the form is not to be sent. */
		onready: (ready: boolean) => void;
	} = $props();

	let failed = $state(false);
	let api: Api | undefined;
	let id: string | undefined;

	/** Another token: each is good for one sending. */
	export function reset() {
		if (!api || id === undefined) return;
		onready(false);
		api.reset(id);
	}

	const widget: Attachment<HTMLElement> = (node) => {
		let gone = false;
		const problem = () => {
			onready(false);
			failed = true;
		};
		const show = async () => {
			try {
				const loaded = await load();
				if (gone) return;
				api = loaded;
				id = api.render(node, {
					sitekey: siteKey,
					size: 'flexible',
					theme: 'dark',
					language: 'es',
					callback: () => {
						onready(true);
						failed = false;
					},
					// It asks for another by itself.
					'expired-callback': () => onready(false),
					'error-callback': problem
				});
			} catch {
				if (!gone) problem();
			}
		};
		const near = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				near.disconnect();
				void show();
			},
			{ rootMargin: '200px' }
		);
		near.observe(node);
		return () => {
			gone = true;
			near.disconnect();
			if (api && id !== undefined) api.remove(id);
			id = undefined;
		};
	};
</script>

<!-- Its height kept from the start, so that the button does not move. -->
<div class="min-h-[65px]" {@attach widget}></div>
<noscript>
	<p class="text-sm text-red-400">Para pedir acceso hace falta JavaScript.</p>
</noscript>
{#if failed}
	<p role="alert" class="text-sm text-red-400">
		No se ha podido comprobar que no eres un robot. Si usas un bloqueador, desactívalo en esta
		página y vuelve a cargarla.
	</p>
{/if}
