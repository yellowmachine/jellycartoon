import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	cancelQuestion,
	PROGRESS_ID,
	watchProgress,
	type ProgressDetail
} from '#lib/server/chat-progress.ts';
import { sseResponse } from '#lib/server/sse.ts';

/** What Preguntar is doing with one of their questions, live (chat-progress.ts): only theirs. */
export const GET: RequestHandler = ({ request, url, locals }) => {
	const id = url.searchParams.get('id') ?? '';
	if (!PROGRESS_ID.test(id)) error(400, 'Falta la pregunta');
	return sseResponse<{ line: string; detail?: ProgressDetail }>(request, (listener) =>
		watchProgress(locals.user!.id, id, (line, detail) => listener({ line, detail }))
	);
};

/** «Parar» (#711): their question stops; what it was doing, cut. */
export const POST: RequestHandler = ({ url, locals }) => {
	const id = url.searchParams.get('id') ?? '';
	if (!PROGRESS_ID.test(id)) error(400, 'Falta la pregunta');
	return new Response(null, { status: cancelQuestion(locals.user!.id, id) ? 204 : 404 });
};
