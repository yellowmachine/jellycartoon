/**
 * The words that wake the voice (#144), to choose on each phone or tablet (Ajustes) and on each
 * satellite (`WAKE_WORD`), by their model's file name in static/wakeword. «Alexa» is openWakeWord's
 * own, trained by them with much more data than the community's «hola casita» (LEEME.md): tried as
 * the house's, with the Echo off (2026-10-27). «Okapi», ours (trained in ../wakeup, 2026-11-02), the
 * same in English and Spanish and without «Alexa»'s non-commercial licence: tried with our voices.
 * «Ocarina», ours too (2026-11-03, 100.000 examples): over «Okapi» in ../wakeup's comparison
 * with music, to be tried with our voices and with «cocina» said around.
 * «Kusanagi», ours too (2026-11-06, 100.000 examples), ku-sa-NA-gui: like «Ocarina» in that
 * comparison, to be tried with our voices and with the TV on.
 * «Makoto», ours too (2026-11-07, 100.000 examples), ma-KO-to, from Makoto Konno: below «Kusanagi»
 * in that comparison (73 % against 94 % without music), wanted by the user anyway, to be tried.
 * «Oye, Alizée», ours too (2026-11-25, 100.000 examples), with «s», «c» or the French «z»: over
 * «Kusanagi» with music in that comparison (83 % against 79 %), below without it (90 % against 94 %)
 * and with voices it was not trained on (67 % against 98 %), to be tried with ours.
 * «Bonjour, Alizée», ours too (2026-11-27, 100.000 examples, with French voices too): below
 * «Kusanagi» in that comparison (84 % against 94 % without music); with voices it was not trained on,
 * said as here («bonyur alisé»), 92 % and 100 %, by a French one only 17 %; never by half of it.
 * «Ciao, Alizée», ours too (2026-11-29, 100.000 examples, half of them Italian): weak in that
 * comparison (67 % without music, 51 % with it), by an Italian voice it was not trained on 48 %;
 * no false wakes with music, by half of it or by «ciao Alice». Put on the satellite to try by voice.
 */
export const WAKE_WORDS = {
	hola_casita: 'hola casita',
	alexa: 'Alexa',
	okapi: 'Okapi',
	ocarina: 'Ocarina',
	kusanagi: 'Kusanagi',
	makoto: 'Makoto',
	oye_alizee: 'Oye, Alizée',
	bonjour_alizee: 'Bonjour, Alizée',
	ciao_alizee: 'Ciao, Alizée'
} as const;

export type WakeWordModel = keyof typeof WAKE_WORDS;

export const DEFAULT_WAKE_WORD: WakeWordModel = 'hola_casita';

export const isWakeWord = (value: unknown): value is WakeWordModel =>
	typeof value === 'string' && Object.hasOwn(WAKE_WORDS, value);
