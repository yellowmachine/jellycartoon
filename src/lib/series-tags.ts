import { ADULT_TAG } from './kids-tag.ts';

/** Series by their tags: the buttons above the list, at home and in the TV view. */

interface Tagged {
	tags: string[];
}

/** The one chosen, in the page's URL. */
export const TAG_PARAM = 'etiqueta';

/**
 * The tags to filter these series by, the one with most of them first. Not one every series has,
 * which filters nothing (a child's «infantil»), nor «+18»: anyone passing by sees the buttons.
 */
export function filterTags(series: Tagged[]) {
	const counts = new Map<string, number>();
	for (const name of series.flatMap((s) => s.tags)) counts.set(name, (counts.get(name) ?? 0) + 1);
	return [...counts]
		.filter(([name, count]) => name !== ADULT_TAG && count < series.length)
		.map(([name, count]) => ({ name, count }))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'));
}

/** The tag in the URL, if it is still one of these: an old link to one that is gone shows them all. */
export function chosenTag(url: { search: string }, tags: { name: string }[]) {
	const name = new URLSearchParams(url.search).get(TAG_PARAM);
	return tags.some((t) => t.name === name) ? name : null;
}

export const withTag = <S extends Tagged>(series: S[], name: string | null) =>
	name === null ? series : series.filter((s) => s.tags.includes(name));

/** The same page with that tag chosen, or with none. */
export function tagUrl(url: { pathname: string; search: string }, name: string | null) {
	const params = new URLSearchParams(url.search);
	params.delete(TAG_PARAM);
	if (name !== null) params.set(TAG_PARAM, name);
	return `${url.pathname}${params.size ? `?${params}` : ''}`;
}
