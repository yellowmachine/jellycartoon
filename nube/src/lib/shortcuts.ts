import type { Section } from 'comun/components/SectionIcon.svelte';
import { sectionIcon, sectionOfPath } from '#lib/nav.ts';

/**
 * Shortcuts (#691): a page of Seilide pinned with 📌, as it was showing it (its query too), on the
 * home page. Each person's own (shortcut, user.schema.ts).
 */

/** One of them, as the pages get it. */
export interface Shortcut {
	id: number;
	path: string;
	name: string;
	/** Its own picture (a station's logo); null, its section's icon. */
	icon: string | null;
}

/** At most this many each: a row of icons, not a second menu. */
export const MAX_SHORTCUTS = 24;
export const MAX_SHORTCUT_NAME = 40;
const MAX_PATH = 500;

/** Pages that are not a place to come back to: the home page itself, signing in or out, the API. */
const NOT_PINNED = ['/', '/login', '/logout', '/api', '/invitacion', '/compartido', '/s', '/p'];

/**
 * What is kept of a page's address: its path and query, inside Seilide; null, not one to pin
 * (another site, the home page, the API…). Without the hash, which only scrolls.
 */
export function pinnablePath(raw: string): string | null {
	if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
	let url: URL;
	try {
		url = new URL(raw, 'http://seilide');
	} catch {
		return null;
	}
	if (url.origin !== 'http://seilide') return null;
	const first = `/${url.pathname.split('/')[1] ?? ''}`;
	if (NOT_PINNED.includes(first)) return null;
	const path = url.pathname + url.search;
	return path.length <= MAX_PATH ? path : null;
}

/** Its name as pinned: the page's title before « · » («Temperatura · Energía · Seilide»). */
export function nameFromTitle(title: string, path: string) {
	const first = title.split(' · ')[0]?.trim();
	const name = first && first !== 'Seilide' ? first : (sectionOfPath(path)?.label ?? path);
	return name.slice(0, MAX_SHORTCUT_NAME);
}

/** Its icon: its section's (Temperatura, Energía's); none for a page out of the bar (Ajustes). */
export const shortcutIcon = (path: string): Section | null => {
	const section = sectionOfPath(path.split('?')[0]!);
	return section ? sectionIcon(section.path) : null;
};

/** Whether this page (path and query) is already pinned. */
export const pinnedAt = <T extends { path: string }>(shortcuts: T[], path: string) =>
	shortcuts.find((s) => s.path === path) ?? null;
