import { SvelteMap } from 'svelte/reactivity';
import { isVideoName } from './episode-names.ts';
import { suggestFilm } from './film-names.ts';
import { extensionOf } from './music-files.ts';
import { UploadList, type UploadItem } from 'comun/upload-list.svelte.ts';

/** A disc just ripped, more likely than a film already made smaller. */
const RIPPED = 15e9;

export interface FilmPlan {
	title: string;
	year: number | null;
	/** Through Cine's inbox, to HEVC. */
	smaller: boolean;
}

/**
 * Cine → Subir (#785): the films chosen, and how each will be called. Outside the page: they take
 * long, and going elsewhere in the app meanwhile does not lose the list. Only touched in the
 * browser.
 */
class FilmUpload {
	/** Of each one, by its id in the list. */
	plans = new SvelteMap<number, FilmPlan>();
	notVideo = $state(0);
	#endpoint = '';

	list = new UploadList({
		endpoint: () => this.#endpoint,
		metadata: (item) => {
			const plan = this.plans.get(item.id)!;
			return {
				titulo: plan.title.trim(),
				anio: plan.year ? String(plan.year) : '',
				reducir: plan.smaller ? 'si' : '',
				nombre: item.path.slice(item.path.lastIndexOf('/') + 1)
			};
		},
		prefix: 'cine',
		notThese: 'No es una película',
		notWritable: 'No se puede escribir en la carpeta de Cine',
		// Tens of GB each: one whole before the next.
		atOnce: 1
	});

	/** Only an mkv is made smaller. */
	canShrink = (item: UploadItem) => extensionOf(item.path) === '.mkv';

	add(chosen: { file: File; path: string }[]) {
		if (this.list.finished) this.reset();
		const films = chosen.filter((c) => isVideoName(c.path));
		this.notVideo += chosen.length - films.length;
		this.list.add(films);
		for (const item of this.list.items) {
			if (this.plans.has(item.id)) continue;
			this.plans.set(item.id, {
				...suggestFilm(item.path),
				smaller: this.canShrink(item) && item.size > RIPPED
			});
		}
	}

	change(item: UploadItem, change: Partial<FilmPlan>) {
		this.plans.set(item.id, { ...this.plans.get(item.id)!, ...change });
	}

	start(endpoint: string) {
		this.#endpoint = endpoint;
		this.list.start();
	}

	reset() {
		this.list.reset();
		this.plans.clear();
		this.notVideo = 0;
	}
}

export const filmUpload = new FilmUpload();
