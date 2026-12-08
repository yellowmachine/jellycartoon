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
 * «Eccomi qua», ours too (2026-11-30, 100.000 examples, half of them Italian), ÈC-co-mi QUA: like
 * «Kusanagi» in that comparison (94 % without music, 83 % with it, against 94 % and 79 %), and by
 * voices it was not trained on 88 % (Italian) and 99 % (Spanish); no false wakes with music. It takes
 * the place of «Ciao, Alizée» (67 %), which only woke said the Italian way. To be tried by voice.
 * «Oye, Jimena», ours too (#690, 2026-12-04, 100.000 examples, all Spanish, the «j» said as here):
 * «Jimena» alone stayed weak (49 %), only its soft «j» sets it apart; with «Oye» before it, 88 % without
 * music and 85 % with it (Kusanagi, 94 % and 79 %), no false wakes with music, and by voices it was not
 * trained on 81 % and 39 %. To be tried by voice.
 * «Juliana», ours too (2026-12-08, 100.000 examples, all Spanish, ju-LIA-na with the «j» said as here):
 * 87 % without music and 83 % with it, no false wakes with music, by voices it was not trained on 64 %
 * and 93 %; it wakes now and then for «Juliano» or «Julián» (left out of its negatives, which made the
 * first one too strict: 78 %). To be tried by voice.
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
	eccomi_qua: 'Eccomi qua',
	oye_jimena: 'Oye, Jimena',
	juliana: 'Juliana'
} as const;

export type WakeWordModel = keyof typeof WAKE_WORDS;

export const DEFAULT_WAKE_WORD: WakeWordModel = 'hola_casita';

export const isWakeWord = (value: unknown): value is WakeWordModel =>
	typeof value === 'string' && Object.hasOwn(WAKE_WORDS, value);
