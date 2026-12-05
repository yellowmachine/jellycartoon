import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { shownSet } from '#lib/server/screensaver/sets.ts';

/** The TV view's screensaver (TvScreensaver, #706): whether it comes on, with a set active. */
export const GET: RequestHandler = async () => json({ on: (await shownSet()) !== null });
