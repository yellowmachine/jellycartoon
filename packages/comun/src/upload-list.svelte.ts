import { Upload, type DetailedError } from 'tus-js-client';
import { keepScreenOn } from './screen-on.ts';

/**
 * The files being sent from a page (the house's Música → Subir #776, Series and Cine #785; Seilide's
 * Tu música #786), like Cloudflare R2's: the whole list first, each file with its progress, cancel
 * all or one. With tus (each one's server/…/tus.ts, own-music-upload.ts): in pieces, a cut one goes on from where it was, even after closing the
 * page (the same files chosen again).
 */

export type UploadStatus = 'cola' | 'subiendo' | 'hecho' | 'ya' | 'error';

export interface UploadItem {
	id: number;
	/** Inside the folder chosen: `Queen/A Night at the Opera/01.flac`, or just its name. */
	path: string;
	size: number;
	sent: number;
	status: UploadStatus;
	problem?: string;
}

export interface UploadOptions {
	endpoint: () => string;
	/** What the server is told of each one: where it goes. */
	metadata: (item: UploadItem) => Record<string, string>;
	/** At the start of what tus keeps of each one: tells apart the pages' halfway uploads. */
	prefix: string;
	/** What to say when the server refuses it: 415 and 503. */
	notThese: string;
	notWritable: string;
	/** At once: on the home network more is not faster, and the list moves in order. */
	atOnce: number;
}

/** Pieces under the server's BODY_SIZE_LIMIT (each app's Dockerfile). */
export const CHUNK = 8 * 1024 * 1024;

export class UploadList {
	items = $state<UploadItem[]>([]);
	started = $state(false);
	startedAt = 0;

	total = $derived(this.items.reduce((sum, i) => sum + (i.status === 'ya' ? 0 : i.size), 0));
	sent = $derived(this.items.reduce((sum, i) => sum + (i.status === 'ya' ? 0 : i.sent), 0));
	done = $derived(this.items.filter((i) => i.status === 'hecho' || i.status === 'ya').length);
	failed = $derived(this.items.filter((i) => i.status === 'error').length);
	busy = $derived(
		this.started && this.items.some((i) => i.status === 'subiendo' || i.status === 'cola')
	);
	finished = $derived(this.started && this.items.length > 0 && !this.busy);

	// Outside the state: the files and their uploads are not shown, only what they say.
	#files = new Map<number, File>();
	#uploads = new Map<number, Upload>();
	#nextId = 1;
	#options: UploadOptions;
	#release: (() => void) | null = null;

	constructor(options: UploadOptions) {
		this.#options = options;
	}

	/** In the order given; the same one chosen twice, once. */
	add(list: { file: File; path: string }[]) {
		for (const { file, path } of list) {
			if (this.items.some((i) => i.path === path && i.size === file.size)) continue;
			const id = this.#nextId++;
			this.#files.set(id, file);
			this.items.push({ id, path, size: file.size, sent: 0, status: 'cola' });
		}
		if (this.started) this.#pump();
	}

	/** `there`: not sent, the server has them. */
	start(there: (item: UploadItem) => boolean = () => false) {
		for (const item of this.items) if (there(item)) item.status = 'ya';
		this.started = true;
		this.startedAt = Date.now();
		this.#pump();
	}

	/** As many going as `atOnce`, in the list's order. */
	#pump() {
		let going = this.items.filter((i) => i.status === 'subiendo').length;
		for (const item of this.items) {
			if (going >= this.#options.atOnce) break;
			if (item.status !== 'cola') continue;
			going++;
			void this.#send(item);
		}
		this.#hold(going > 0);
	}

	/** While something goes: the screen on (a laptop asleep cuts it), and closing asks first. */
	#hold(on: boolean) {
		if (on && !this.#release) {
			const ask = (e: BeforeUnloadEvent) => e.preventDefault();
			const screen = keepScreenOn(() => {});
			window.addEventListener('beforeunload', ask);
			this.#release = () => {
				screen();
				window.removeEventListener('beforeunload', ask);
			};
		} else if (!on) {
			this.#release?.();
			this.#release = null;
		}
	}

	async #send(item: UploadItem) {
		const file = this.#files.get(item.id);
		if (!file) return;
		item.status = 'subiendo';
		item.problem = undefined;
		const metadata = this.#options.metadata(item);
		const upload = new Upload(file, {
			endpoint: this.#options.endpoint(),
			chunkSize: CHUNK,
			retryDelays: [0, 1000, 3000, 5000, 10000, 30000],
			metadata,
			// Where it goes too: the same file to another place is another upload.
			fingerprint: async () =>
				[this.#options.prefix, ...Object.values(metadata), file.size, file.lastModified].join('|'),
			removeFingerprintOnSuccess: true,
			onProgress: (bytes) => (item.sent = bytes),
			onSuccess: () => {
				item.sent = item.size;
				item.status = 'hecho';
				this.#uploads.delete(item.id);
				this.#pump();
			},
			onError: (error) => {
				this.#uploads.delete(item.id);
				const status = (error as DetailedError).originalResponse?.getStatus();
				if (status === 409) item.status = 'ya';
				else {
					item.status = 'error';
					item.problem =
						status === 507
							? 'No cabe en el disco'
							: status === 415
								? this.#options.notThese
								: status === 413
									? 'Pesa demasiado'
									: status === 503
										? this.#options.notWritable
										: 'No se pudo subir';
				}
				this.#pump();
			},
			// Refused (it is already there, it does not fit): not again.
			onShouldRetry: (error) => {
				const status = error.originalResponse?.getStatus() ?? 0;
				return status === 0 || (status >= 500 && status !== 503 && status !== 507);
			}
		});
		this.#uploads.set(item.id, upload);
		// Begun before and cut: from where it was.
		const previous = await upload.findPreviousUploads();
		// Taken out of the list meanwhile.
		if (this.#uploads.get(item.id) !== upload) return;
		if (previous[0]) upload.resumeFromPreviousUpload(previous[0]);
		upload.start();
	}

	/** Out of the list: stopped if it was going, its pieces deleted from the server. */
	remove(item: UploadItem) {
		const upload = this.#uploads.get(item.id);
		this.#uploads.delete(item.id);
		if (upload) void upload.abort(true).catch(() => {});
		this.#files.delete(item.id);
		this.items = this.items.filter((i) => i.id !== item.id);
		if (this.started) this.#pump();
	}

	retry(item: UploadItem) {
		item.status = 'cola';
		item.sent = 0;
		this.#pump();
	}

	/** What is left to send, out of the list; what was sent stays. */
	cancelAll() {
		// Those waiting first: taking out one that goes would start the next.
		for (const status of ['cola', 'subiendo'])
			for (const item of this.items.filter((i) => i.status === status)) this.remove(item);
	}

	reset() {
		this.cancelAll();
		this.items = [];
		this.#files.clear();
		this.started = false;
	}

	/** One of a page closed in the middle: tus keeps where it was going (localStorage). */
	leftHalfway() {
		return Object.keys(localStorage).some((k) => k.startsWith(`tus::${this.#options.prefix}|`));
	}
}
