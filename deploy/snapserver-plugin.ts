#!/usr/bin/env bun
/**
 * The control script of the house's source on its snapserver (#751, phase 2): deploy/snapserver.conf
 * gives it to the source (`controlscript`), and snapserver starts it and talks to it by its stdin and
 * stdout, one JSON-RPC message per line
 * (https://github.com/snapcast/snapcast/blob/develop/doc/json_rpc_api/stream_plugin.md).
 *
 * It only passes things on: what the house plays, already in Snapcast's words, from the house's
 * /api/v1/snapserver/eventos (snapserver-plugin.ts there), and what snapserver asks, to
 * /api/v1/snapserver/orden. With the key the house leaves in the data folder they share. In the
 * image as it is (no imports): Bun runs it.
 *
 * Its arguments (`controlscriptparams`, and snapserver's own --stream, --snapcast-host…):
 *   --casa=http://127.0.0.1:3000   the house's app (on the host's network, as snapserver)
 *   --clave=/data/snapserver-plugin.key
 */

type Message = { id?: number | string; method?: string; params?: unknown };

const HEADER = 'x-snapserver-clave';
/** Without the house, or its key not there yet: tried again this long after. */
const RETRY_MS = 3_000;
const ORDER_MS = 8_000;

/** Before the house says anything: nothing on, nothing to ask. */
const NOTHING = {
	playbackStatus: 'stopped',
	loopStatus: 'none',
	shuffle: false,
	position: 0,
	canControl: false,
	canPlay: false,
	canPause: false,
	canGoNext: false,
	canGoPrevious: false,
	canSeek: false
};

export interface PluginDeps {
	/** A line to snapserver (stdout). */
	write: (line: string) => void;
	readKey: () => Promise<string>;
	casa: string;
	fetch?: typeof fetch;
}

export function createPlugin(deps: PluginDeps) {
	const doFetch = deps.fetch ?? fetch;
	let properties: Record<string, unknown> = { ...NOTHING };
	let metadata: Record<string, unknown> = {};
	let stopped = false;
	let current: AbortController | null = null;

	const send = (msg: object) => deps.write(JSON.stringify({ jsonrpc: '2.0', ...msg }));
	const say = (severity: 'info' | 'warning' | 'error', message: string) =>
		send({ method: 'Plugin.Stream.Log', params: { severity, message } });

	/**
	 * A request not done. With `data` too: snapserver 0.31 does not read an error without it («type
	 * must be string, but is null», tried on 2026-12-09) and leaves its client unanswered.
	 */
	const fail = (id: number | string, code: number, message: string) =>
		send({ id, error: { code, message, data: message } });

	/** What the house says: kept, and told to snapserver. */
	function heard(said: {
		properties?: Record<string, unknown>;
		metadata?: Record<string, unknown>;
	}) {
		if (said.properties) properties = said.properties;
		if (said.metadata) metadata = said.metadata;
		send({
			method: 'Plugin.Stream.Player.Properties',
			params: said.metadata ? { ...properties, metadata: said.metadata } : properties
		});
	}

	/** The house's live word, until it stops: then again, a while after. */
	async function follow() {
		while (!stopped) {
			current = new AbortController();
			try {
				const res = await doFetch(`${deps.casa}/api/v1/snapserver/eventos`, {
					headers: { [HEADER]: await deps.readKey() },
					signal: current.signal
				});
				if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
				say('info', 'Conectado a la casa');
				let buffer = '';
				const decoder = new TextDecoder();
				for await (const chunk of res.body) {
					buffer += decoder.decode(chunk, { stream: true });
					let end: number;
					while ((end = buffer.indexOf('\n\n')) >= 0) {
						const event = buffer.slice(0, end);
						buffer = buffer.slice(end + 2);
						const data = event
							.split('\n')
							.filter((l) => l.startsWith('data:'))
							.map((l) => l.slice(5).trimStart())
							.join('\n');
						if (!data) continue;
						try {
							heard(JSON.parse(data));
						} catch {
							// Not one of its: skipped.
						}
					}
				}
			} catch (err) {
				if (stopped) return;
				say('warning', `Sin la casa: ${err instanceof Error ? err.message : String(err)}`);
			}
			// Gone: nothing can be asked of it until it is back.
			if (properties.canControl) heard({ properties: { ...NOTHING }, metadata: {} });
			await new Promise((r) => setTimeout(r, RETRY_MS));
		}
	}

	/** One of snapserver's messages: its requests answered; anything else, nothing. */
	async function received(line: string) {
		let msg: Message;
		try {
			msg = JSON.parse(line);
		} catch {
			return;
		}
		if (msg.id === undefined || typeof msg.method !== 'string') return;
		if (msg.method === 'Plugin.Stream.Player.GetProperties')
			return send({ id: msg.id, result: { ...properties, metadata } });
		if (
			msg.method !== 'Plugin.Stream.Player.Control' &&
			msg.method !== 'Plugin.Stream.Player.SetProperty'
		)
			return fail(msg.id, -32601, 'Method not found');
		try {
			const res = await doFetch(`${deps.casa}/api/v1/snapserver/orden`, {
				method: 'POST',
				headers: { [HEADER]: await deps.readKey(), 'content-type': 'application/json' },
				body: JSON.stringify({ method: msg.method, params: msg.params }),
				signal: AbortSignal.timeout(ORDER_MS)
			});
			const body = (await res.json().catch(() => null)) as { problem?: string } | null;
			if (!res.ok || body?.problem)
				return fail(msg.id, -32000, body?.problem ?? `La casa dice HTTP ${res.status}`);
			send({ id: msg.id, result: 'ok' });
		} catch (err) {
			fail(
				msg.id,
				-32000,
				`La casa no contesta: ${err instanceof Error ? err.message : String(err)}`
			);
		}
	}

	return {
		/** Ready for snapserver's requests, and following the house. */
		start() {
			send({ method: 'Plugin.Stream.Ready' });
			void follow();
		},
		received,
		stop() {
			stopped = true;
			current?.abort();
		}
	};
}

const arg = (name: string) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;

if (import.meta.main) {
	const keyFile = arg('clave') ?? '/data/snapserver-plugin.key';
	const plugin = createPlugin({
		write: (line) => process.stdout.write(`${line}\n`),
		readKey: async () => (await Bun.file(keyFile).text()).trim(),
		casa: (arg('casa') ?? 'http://127.0.0.1:3000').replace(/\/+$/, '')
	});
	plugin.start();
	for await (const line of console) void plugin.received(line);
	// Snapserver gone (its stdin closed): so is this.
	plugin.stop();
	process.exit(0);
}
