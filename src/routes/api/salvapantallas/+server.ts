import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { homeSeries } from '#lib/server/watching.ts';

/**
 * The TV view's screensaver (TvScreensaver): the series whose backdrops pass on it, as in Inicio's
 * row: a child's only, and none tagged «+18».
 */
export const GET: RequestHandler = async () =>
	json((await homeSeries(30)).map((s) => ({ id: s.id, title: s.title })));
