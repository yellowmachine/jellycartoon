import { SvelteMap } from 'svelte/reactivity';
import {
	isSubtitleName,
	isVideoName,
	planEpisodes,
	subtitleOf,
	type EpisodePlan,
	type EpisodeThere
} from './episode-upload.ts';
import { UploadList, type UploadItem } from 'comun/upload-list.svelte.ts';

/**
 * Series → Subir (#785): the episodes chosen and what each will be. Outside the page: a season
 * takes long, and going to watch something meanwhile does not lose the list. Only touched in the
 * browser.
 */
class SeriesUpload {
	/** The series there is, or a new one's name. */
	seriesId = $state<number | null>(null);
	newName = $state('');
	/** Of each video, by its id in the list. */
	plans = new SvelteMap<number, EpisodePlan>();
	/** Of each loose subtitle: its video, and its language. */
	subtitles = new SvelteMap<number, { video: number; lang: string }>();
	/** Changed by hand: not numbered again. */
	#byHand = new Set<number>();
	notVideo = $state(0);
	orphans = $state(0);
	#endpoint = '';

	list = new UploadList({
		endpoint: () => this.#endpoint,
		metadata: (item) => {
			const subtitle = this.subtitles.get(item.id);
			const plan = this.planOf(item)!;
			return {
				serie: this.seriesId ? String(this.seriesId) : '',
				nueva: this.seriesId ? '' : this.newName.trim(),
				temporada: String(plan.season),
				numero: String(plan.number),
				titulo: plan.title,
				nombre: item.path.slice(item.path.lastIndexOf('/') + 1),
				idioma: subtitle?.lang ?? ''
			};
		},
		prefix: 'series',
		notThese: 'No es un capítulo',
		notWritable: 'No se puede escribir en la carpeta de series',
		// Big ones: each whole sooner, to be converting while the next arrives.
		atOnce: 2
	});

	planOf(item: UploadItem) {
		return this.plans.get(this.subtitles.get(item.id)?.video ?? item.id);
	}

	get videos() {
		return this.list.items.filter((i) => !this.subtitles.has(i.id));
	}

	add(chosen: { file: File; path: string }[], there: EpisodeThere[]) {
		if (this.list.finished) this.reset();
		const videos = chosen.filter((c) => isVideoName(c.path));
		const subtitles = chosen.filter((c) => isSubtitleName(c.path));
		this.notVideo += chosen.length - videos.length - subtitles.length;
		this.list.add(videos);
		const all = this.videos;
		const paths = all.map((v) => v.path);
		// Each with its video, or left out.
		const found = subtitles.map((s) => ({ ...s, of: subtitleOf(s.path, paths) }));
		this.orphans += found.filter((s) => !s.of).length;
		const mine = found.filter((s) => s.of);
		this.list.add(mine);
		for (const s of mine) {
			const item = this.list.items.find((i) => i.path === s.path && i.size === s.file.size);
			if (item) this.subtitles.set(item.id, { video: all[s.of!.video].id, lang: s.of!.lang });
		}
		// Subtitles first: the conversion reads them, and it begins as soon as a video is whole.
		this.list.items.sort(
			(a, b) => Number(this.subtitles.has(b.id)) - Number(this.subtitles.has(a.id))
		);
		this.replan(there);
	}

	/** Numbered again (other series, other files), but for those changed by hand. */
	replan(there: EpisodeThere[], season?: number) {
		const items = this.videos.filter((i) => !this.#byHand.has(i.id));
		const plans = planEpisodes(
			items.map((i) => ({ path: i.path, size: i.size })),
			there,
			season
		);
		items.forEach((item, n) => this.plans.set(item.id, plans[n]));
	}

	/** «Temporada para todos». */
	seasonForAll(season: number, there: EpisodeThere[]) {
		this.#byHand.clear();
		this.replan(there, season);
		for (const item of this.videos) this.#byHand.add(item.id);
	}

	change(item: UploadItem, change: Partial<EpisodePlan>) {
		this.#byHand.add(item.id);
		this.plans.set(item.id, { ...this.plans.get(item.id)!, ...change });
	}

	/** A video, with its subtitles. */
	remove(item: UploadItem) {
		for (const [id, s] of [...this.subtitles]) {
			if (s.video !== item.id) continue;
			const subtitle = this.list.items.find((i) => i.id === id);
			if (subtitle) this.list.remove(subtitle);
			this.subtitles.delete(id);
		}
		this.list.remove(item);
		this.plans.delete(item.id);
	}

	start(endpoint: string, there: (item: UploadItem) => boolean) {
		this.#endpoint = endpoint;
		this.list.start(there);
	}

	reset() {
		this.list.reset();
		this.plans.clear();
		this.subtitles.clear();
		this.#byHand.clear();
		this.notVideo = 0;
		this.orphans = 0;
	}
}

export const seriesUpload = new SeriesUpload();
