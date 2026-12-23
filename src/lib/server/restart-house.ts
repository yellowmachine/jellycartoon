import { log } from '#lib/server/log.ts';

let restarting = false;

/**
 * The house, down and up again by Docker's `restart: unless-stopped`: its own SIGTERM, as when
 * Docker stops it (hooks.server.ts), after a moment, for the answer to get to the browser.
 */
export function restartHouse(why: string) {
	if (restarting) return;
	restarting = true;
	log.info('servidor', why);
	setTimeout(() => process.kill(process.pid, 'SIGTERM'), 500);
}
