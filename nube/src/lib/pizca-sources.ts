import type { SourceDef } from '#lib/pizca/source.ts';

/**
 * Sources of Pizca's already written (#711), offered in «Reglas → Fuentes» to add with one tap:
 * data like any other source, and gone like any other.
 */

/** ProtonDB: how a Steam game runs on Linux and the Steam Deck, from its public summary. */
export const PROTONDB: SourceDef = {
	name: 'proton',
	about:
		'ProtonDB’s rating of a Steam game (how it runs on Linux and the Steam Deck), by its Steam app id (a wish’s `steam_app`); e.g. `proton(app: w.steam_app).any? { |p| p.tier == :platinum }`',
	label: 'ProtonDB',
	does: 'Cómo va cada juego de Steam en Linux y en la Steam Deck, según quienes lo juegan.',
	url: 'https://www.protondb.com/api/v1/reports/summaries/{app}.json',
	params: {
		app: { about: 'the Steam app id', label: 'número del juego en Steam', kind: 'digits' }
	},
	fields: {
		tier: {
			path: 'tier',
			type: { oneOf: ['platinum', 'gold', 'silver', 'bronze', 'borked'] },
			about:
				'its rating: :platinum (perfect), :gold (fine after tweaks), :silver, :bronze, :borked (does not run); nil if not rated yet'
		},
		reports: { path: 'total', type: 'number', about: 'how many players reported it' }
	}
};

export const SUGGESTED_SOURCES: { def: SourceDef; label: string; why: string }[] = [
	{
		def: PROTONDB,
		label: 'ProtonDB',
		why: 'Cómo va cada juego de Steam en Linux y en la Steam Deck: para tus Deseos.'
	}
];
