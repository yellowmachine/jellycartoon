import {
	rpcOf,
	summarize,
	type SnapOrder,
	type SnapOrderResult,
	type SnapStatus
} from '../../packages/comun/src/snap-control.ts';

/**
 * Altavoces through the satellite (#751, phase 1): it watches the snapserver Seilide tells it (the
 * same its snapclient plays from), by its control's WebSocket (ws://<host>:1780/jsonrpc), which
 * says each change; and on each, what it plays and where (`summarize`, without its addresses) goes
 * to Seilide. The orders Seilide sends are done only if they are among snap-control.ts's.
 */

/** Its control: the WebSocket (with its notices) and the one-shot POST, both here. */
const CONTROL_PORT = 1780;
/** Several changes at once (a song starting mutes and unmutes…): one status for them all. */
const SETTLE_MS = 400;
/** Told again this often even with nothing new, so Seilide knows it is still true. */
const AGAIN_MS = 60_000;
/** After a dropped connection, tried again this long after. */
const RETRY_MS = 5_000;
const CALL_MS = 5_000;

export interface SnapControlDeps {
	/** What it plays now, to Seilide: with the snapserver it is of. */
	report: (snapserver: string, status: SnapStatus) => Promise<void>;
	/** An order's answer, to Seilide. */
	answer: (result: SnapOrderResult) => Promise<void>;
	log: (text: string) => void;
	/** For tests: how it connects. */
	connect?: (url: string) => WebSocket;
}

/** «192.168.1.20» or «casa.local:1704»: its host (the control is on its own port). */
const hostOf = (server: string) => server.split(':')[0]!;

export function createSnapControl(deps: SnapControlDeps) {
	const connect = deps.connect ?? ((url: string) => new WebSocket(url));
	let server: string | null = null;
	let socket: WebSocket | null = null;
	let retry: ReturnType<typeof setTimeout> | undefined;
	let settle: ReturnType<typeof setTimeout> | undefined;
	let again: ReturnType<typeof setInterval> | undefined;
	let lastSent = '';
	let nextId = 1;
	/** GetStatus asked on the WebSocket: its id, to know its answer among the notices. */
	let asking: number | null = null;
	/**
	 * Orders sent on the same WebSocket, waiting for their answer by its id. Not by POST: snapserver
	 * 0.31 answers a reused HTTP connection one behind after a Group.SetMute (tried on 2026-12-09).
	 */
	const waiting = new Map<number, (answer: { error?: { message?: string } }) => void>();
	const taken = new Set<string>();

	function askStatus() {
		if (socket?.readyState !== WebSocket.OPEN) return;
		asking = nextId++;
		socket.send(JSON.stringify({ id: asking, jsonrpc: '2.0', method: 'Server.GetStatus' }));
	}

	/** Something changed: what it plays asked again, once for several at once. */
	function changed() {
		clearTimeout(settle);
		settle = setTimeout(askStatus, SETTLE_MS);
	}

	function send(status: SnapStatus, force = false) {
		const said = JSON.stringify(status);
		if (!server || (!force && said === lastSent)) return;
		lastSent = said;
		deps
			.report(server, status)
			.catch((err) =>
				deps.log(
					`Altavoces, sin avisar a Seilide: ${err instanceof Error ? err.message : String(err)}`
				)
			);
	}

	function open() {
		clearTimeout(retry);
		if (!server) return;
		const watched = server;
		const ws = connect(`ws://${hostOf(watched)}:${CONTROL_PORT}/jsonrpc`);
		socket = ws;
		ws.addEventListener('open', () => {
			deps.log(`Altavoces: mirando el snapserver de ${hostOf(watched)}`);
			askStatus();
		});
		ws.addEventListener('message', (event) => {
			let msg: { id?: unknown; method?: unknown; result?: { server?: unknown }; error?: unknown };
			try {
				msg = JSON.parse(String(event.data));
			} catch {
				return;
			}
			// A notice («Stream.OnUpdate», «Group.OnMute»…): asked again.
			if (msg.id === undefined && typeof msg.method === 'string') return changed();
			const order = typeof msg.id === 'number' ? waiting.get(msg.id) : undefined;
			if (order) return order(msg as { error?: { message?: string } });
			if (msg.id !== asking) return;
			asking = null;
			const status = summarize(msg.result?.server);
			if (status) send(status);
		});
		ws.addEventListener('close', () => {
			if (socket !== ws) return;
			socket = null;
			if (server === watched) retry = setTimeout(open, RETRY_MS);
		});
		// Its close comes after: tried again there.
		ws.addEventListener('error', () => {});
	}

	function close() {
		clearTimeout(retry);
		clearTimeout(settle);
		const old = socket;
		socket = null;
		old?.close();
	}

	return {
		/** The snapserver told now (null, none): the same, nothing; another, watched instead. */
		follow(next: string | null) {
			if (next === server) return;
			close();
			server = next;
			lastSent = '';
			clearInterval(again);
			if (!next) return;
			open();
			again = setInterval(() => {
				if (lastSent) send(JSON.parse(lastSent) as SnapStatus, true);
			}, AGAIN_MS);
		},

		/** Seilide's orders, each once: only those of the list, then answered. */
		async doOrders(orders: SnapOrder[]) {
			for (const order of orders) {
				if (taken.has(order.id)) continue;
				taken.add(order.id);
				const result = await this.doOrder(order);
				if (result.problem) deps.log(`Altavoces: ${result.problem}`);
				await deps.answer(result).catch(() => {});
				// What it did shows in the notices; asked again anyway, in case it said nothing.
				changed();
			}
		},

		async doOrder(order: SnapOrder): Promise<SnapOrderResult> {
			const call = rpcOf(order);
			if (!call) return { id: order.id, problem: 'Esa orden no se hace' };
			if (!server) return { id: order.id, problem: 'Este satélite no tiene snapserver' };
			const ws = socket;
			if (ws?.readyState !== WebSocket.OPEN)
				return { id: order.id, problem: 'El snapserver no contesta' };
			const id = nextId++;
			const answer = await new Promise<{ error?: { message?: string } } | null>((resolve) => {
				const timer = setTimeout(() => {
					waiting.delete(id);
					resolve(null);
				}, CALL_MS);
				waiting.set(id, (a) => {
					clearTimeout(timer);
					waiting.delete(id);
					resolve(a);
				});
				ws.send(JSON.stringify({ id, jsonrpc: '2.0', ...call }));
			});
			if (!answer) return { id: order.id, problem: 'El snapserver no contesta' };
			if (answer.error)
				return {
					id: order.id,
					// «Unknown: …»: how snapserver passes on its source's own words.
					problem: `El snapserver dice: ${(answer.error.message ?? 'no').replace(/^Unknown: /, '')}`
				};
			return { id: order.id };
		},

		stop: () => {
			clearInterval(again);
			server = null;
			close();
		}
	};
}
