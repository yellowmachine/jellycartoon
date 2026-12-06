import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { PROGRESS_ID, watchProgress } from '#lib/server/chat-progress.ts';
import { sseResponse } from '#lib/server/sse.ts';

/** What Preguntar is doing with one of their questions, live (chat-progress.ts): only theirs. */
export const GET: RequestHandler = ({ request, url, locals }) => {
	const id = url.searchParams.get('id') ?? '';
	if (!PROGRESS_ID.test(id)) error(400, 'Falta la pregunta');
	return sseResponse<{ line: string }>(request, (listener) =>
		watchProgress(locals.user!.id, id, (line) => listener({ line }))
	);
};
