import { APP_VERSION } from '$app/env/private';
import { subtitleQueue } from '#lib/server/auto-subtitles.ts';
import { inboxStatus } from '#lib/server/cinema/inbox.ts';
import { labelQueue } from '#lib/server/episode-labels.ts';
import { makingClips } from '#lib/server/game-clips.ts';
import { lightNow } from '#lib/server/library/light.ts';
import { workerStatus } from '#lib/server/library/worker.ts';
import { restartHouse } from '#lib/server/restart-house.ts';
import { soundingNow } from '#lib/server/sounding.ts';
import { uploadingNow } from '#lib/server/uploads/tus.ts';

/**
 * Ajustes → Casa → Reiniciar: for a house where nobody uses a terminal. Only this app, not the
 * other containers, and it does not apply a new compose or `.env` (that takes `up -d`).
 */

/** This run of the app: another one answers once it has restarted. */
export const BOOT = crypto.randomUUID();

/** In development nothing brings it up again; in the image, Docker does. */
export const canRestart = APP_VERSION !== 'dev';

/** What is under way and a restart touches, in words; what cannot be asked, left out. */
export async function underWay(): Promise<string[]> {
	const [sounding, subtitles, labels] = await Promise.allSettled([
		soundingNow(),
		subtitleQueue(),
		labelQueue()
	]);
	const film = inboxStatus().current;
	return [
		...(sounding.status === 'fulfilled'
			? sounding.value.map((s) => s.said[0].toUpperCase() + s.said.slice(1))
			: []),
		uploadingNow() && 'Se están subiendo archivos',
		workerStatus().currentId !== null &&
			'Se está convirtiendo un capítulo: empezará otra vez desde el principio',
		film && `Se está haciendo más pequeña «${film.name}»: empezará otra vez desde el principio`,
		lightNow() && 'Se está haciendo la versión ligera de un capítulo: empezará otra vez',
		makingClips() && 'Se están haciendo vídeos de los juegos: seguirán al volver',
		subtitles.status === 'fulfilled' &&
			subtitles.value.running &&
			'Se están haciendo subtítulos: los que están a medias empezarán otra vez',
		labels.status === 'fulfilled' &&
			labels.value.running &&
			'Se está etiquetando un capítulo: empezará otra vez'
	].filter((x) => typeof x === 'string');
}

export function restartFromSettings(who: string) {
	if (!canRestart) return false;
	restartHouse(`Reinicio pedido por ${who} desde Ajustes`);
	return true;
}
