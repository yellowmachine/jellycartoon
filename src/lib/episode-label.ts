/**
 * An episode's title as the TV view shows it, without what is only its file's name: MakeMKV's
 * « t00» at the end, a disc's code («A2», «DISC 1-B1»). The AI's or a hand-written title replaces
 * those (episodeTitle in the schema); until then, only the episode's number.
 */
export function cleanEpisodeTitle(title: string | null | undefined): string | null {
	const name = (title ?? '').replace(/(?:^|[\s_-]+)t\d{2}$/i, '').trim();
	if (!name) return null;
	// A disc's: «DISC 1», «Disk2».
	if (/\bdis[ck]\s*\d/i.test(name)) return null;
	// Only a code: «A2», «12», «B1».
	if (/^[a-z]?\d{1,3}[a-z]?$/i.test(name)) return null;
	return name;
}

/** «T1 E3 · Big Sister», or «E3 · …» without the season; «T1 E3» alone if the title is a file's. */
export function episodeLabel(
	ep: { season: number; number: number; title: string | null },
	{ season = true }: { season?: boolean } = {}
) {
	const where = season ? `T${ep.season} E${ep.number}` : `E${ep.number}`;
	const title = cleanEpisodeTitle(ep.title);
	return title ? `${where} · ${title}` : where;
}
