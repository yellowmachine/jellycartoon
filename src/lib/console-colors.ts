/** Each console's colour in the games' pages (their titles and what has the focus); lime for others. */
const COLORS: Record<string, string> = {
	nes: '#f87171',
	snes: '#a78bfa',
	gb: '#a3e635',
	gbc: '#fbbf24',
	gba: '#818cf8',
	mastersystem: '#fb7185',
	megadrive: '#38bdf8',
	atari2600: '#fb923c',
	arcade: '#e879f9',
	amstrad: '#facc15',
	spectrum: '#22d3ee',
	steam: '#67e8f9',
	favoritos: '#fcd34d'
};
export const consoleColor = (system: string | undefined) => COLORS[system ?? ''] ?? '#a3e635';
