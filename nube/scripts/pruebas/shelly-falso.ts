/**
 * A pretend Shelly plug for the checks (recorridos.ts): it connects to Seilide's address with its
 * token, as a real one does with its outbound WebSocket, and speaks its JSON-RPC 2.0
 * (src/lib/server/plugs/shelly.ts, https://shelly-api-docs.shelly.cloud/gen2/General/RPCProtocol):
 * its whole state on connecting, what is asked answered, and on or off at once when told
 * (Switch.Set), as a Plug M Gen3 does. Never a real one: no relay, no counter going up.
 */
const ID = 'shellyplugmg3-pruebas';

/** Connects to `url` (ws://…/api/enchufe/<token>); resolves when it is open. */
export async function fakeShelly(url: string) {
	const ws = new WebSocket(url);
	let output = false;
	/** Each method Seilide called, with its params, in order. */
	const calls: { method: string; params: unknown }[] = [];
	const sw = () => ({ id: 0, output, apower: output ? 7.5 : 0, aenergy: { total: 1000 } });
	const send = (frame: object) => ws.send(JSON.stringify({ src: ID, dst: 'seilide', ...frame }));

	const results: Record<string, (params: Record<string, unknown>) => unknown> = {
		'Shelly.GetDeviceInfo': () => ({ id: ID, model: 'S3PL-30110EU', gen: 3, ver: '1.8.99' }),
		'Wifi.GetStatus': () => ({ sta_ip: '192.168.1.50', status: 'got ip' }),
		'Switch.GetStatus': sw,
		'Sys.GetConfig': () => ({ location: { tz: 'Europe/Madrid' } }),
		'Schedule.List': () => ({ jobs: [] }),
		'Schedule.Create': () => ({ id: calls.length }),
		'Switch.Set': (params) => {
			const was_on = output;
			output = params.on === true;
			// As a real one: what changed, at once.
			setTimeout(() => send({ method: 'NotifyStatus', params: { 'switch:0': sw() } }), 50);
			return { was_on };
		}
	};

	ws.onmessage = (e) => {
		const frame = JSON.parse(String(e.data)) as {
			id?: number;
			method?: string;
			params?: Record<string, unknown>;
		};
		if (typeof frame.id !== 'number' || !frame.method) return;
		calls.push({ method: frame.method, params: frame.params });
		const answer = results[frame.method];
		send({ id: frame.id, result: answer ? answer(frame.params ?? {}) : {} });
	};
	await new Promise((ok, no) => {
		ws.onopen = ok;
		ws.onerror = () => no(new Error(`El Shelly falso no pudo conectar a ${url}`));
	});
	send({
		method: 'NotifyFullStatus',
		params: { 'switch:0': sw(), wifi: { sta_ip: '192.168.1.50' } }
	});

	return {
		calls,
		/** On or off, as it is now. */
		on: () => output,
		close: () => ws.close()
	};
}
