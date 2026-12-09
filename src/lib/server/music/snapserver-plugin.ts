import { randomBytes, timingSafeEqual } from 'node:crypto';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { albumCoverFile, dataRoot } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';
import { stopDjOnSnapcast } from '#lib/server/music/dj.ts';
import {
	controlSnapcast,
	snapcastEnabled,
	snapcastNow,
	watchSnapcast
} from '#lib/server/music/snapcast.ts';
import {
	pluginChanges,
	pluginCommand,
	pluginView,
	type PluginMetadata
} from './snapserver-props.ts';

/**
 * The house presented to its snapserver (#751, phase 2): the control script on its source
 * (deploy/snapserver-plugin.ts, which snapserver starts) follows what plays here and passes on
 * what is asked of it, at /api/v1/snapserver. With a key only this machine has: written here in
 * the data folder it shares with snapserver's container, read there; no compose, no .env.
 */

export const PLUGIN_KEY_FILE = path.join(dataRoot, 'snapserver-plugin.key');
export const PLUGIN_KEY_HEADER = 'x-snapserver-clave';

let key: Buffer | null = null;

/** At start, with Snapcast: the key, made the first time. */
export async function preparePluginKey() {
	if (!snapcastEnabled) return;
	try {
		key = Buffer.from((await readFile(PLUGIN_KEY_FILE, 'utf8')).trim());
		if (key.length >= 32) return;
	} catch {
		// Not made yet.
	}
	const made = randomBytes(32).toString('hex');
	await writeFile(PLUGIN_KEY_FILE, made, { mode: 0o600 });
	await chmod(PLUGIN_KEY_FILE, 0o600);
	key = Buffer.from(made);
}

/** The request comes from the control script: it has the key. */
export function fromPlugin(request: Request) {
	const given = Buffer.from(request.headers.get(PLUGIN_KEY_HEADER) ?? '');
	return Boolean(key && given.length === key.length && timingSafeEqual(given, key));
}

/** The library's cover, as snapserver takes it (it keeps it and gives it its own address). */
async function artData(albumId: number): Promise<PluginMetadata['artData']> {
	try {
		return { data: (await readFile(albumCoverFile(albumId))).toString('base64'), extension: 'jpg' };
	} catch {
		return undefined;
	}
}

/** For the script's live connection: what to tell its snapserver, when it changes. */
export function watchForPlugin(listener: (said: object) => void) {
	const changes = pluginChanges();
	// One after the other: a cover read must not let a later state go first.
	let chain = Promise.resolve();
	return watchSnapcast((state) => {
		const view = pluginView(state);
		const said = changes(view);
		if (!said) return;
		chain = chain.then(async () => {
			if (said.metadata && view.coverAlbumId !== null) {
				const art = await artData(view.coverAlbumId);
				listener({ ...said, metadata: { ...said.metadata, ...(art ? { artData: art } : {}) } });
			} else listener(said);
		});
	});
}

/** What snapserver asks (Plugin.Stream.Player.Control / SetProperty): null, done; or why not. */
export async function doPluginRequest(method: unknown, params: unknown): Promise<string | null> {
	const now = snapcastNow();
	const order = pluginCommand(method, params, now);
	if (!order) return 'No sé hacer eso';
	try {
		switch (order.action) {
			case 'stop':
				stopDjOnSnapcast();
				await controlSnapcast({ action: 'stop' });
				break;
			case 'loop':
				await controlSnapcast({ action: 'repeat', value: order.repeat });
				await controlSnapcast({ action: 'single', value: order.single });
				break;
			default:
				await controlSnapcast(order);
		}
		return null;
	} catch (error) {
		log.warn('musica', 'Orden de snapserver', { error });
		return error instanceof Error ? error.message : String(error);
	}
}
