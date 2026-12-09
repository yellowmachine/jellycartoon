import { error, json } from '@sveltejs/kit';
import { statusOf } from 'comun/snap-control.ts';
import type { RequestHandler } from './$types';
import { speakersSaid } from '#lib/server/speakers-satellite.ts';
import { satelliteRequest, snapserverOf } from '#lib/server/satellites.ts';

/** What one says is far more than a home's snapserver. */
const MAX_BYTES = 64 * 1024;

/**
 * What a satellite's snapserver plays now (#751): checked again here (statusOf), and kept only if
 * it is the snapserver Seilide told it (Ajustes), not another it found.
 */
export const POST: RequestHandler = async ({ request }) => {
	const { k, satellite } = await satelliteRequest(request);
	if (Number(request.headers.get('content-length')) > MAX_BYTES) error(413, 'Demasiado');
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const status = statusOf(body?.status);
	if (!status || typeof body?.snapserver !== 'string') error(400, 'No es un estado');
	if (body.snapserver !== (await snapserverOf(k, satellite.id))) error(409, 'No es su snapserver');
	speakersSaid(k.familyId, satellite.id, body.snapserver, status);
	return json({ ok: true });
};
