/**
 * What a session's browser says it is (its user agent), in a few words, to recognise it in
 * Ajustes → Cuenta (#657): «Chrome en Android», «Firefox en Linux». Not to trust: only to read.
 */

const BROWSERS: [RegExp, string][] = [
	[/SamsungBrowser\//, 'Samsung Internet'],
	[/Edg(A|iOS)?\//, 'Edge'],
	[/OPR\/|Opera/, 'Opera'],
	[/Firefox\/|FxiOS\//, 'Firefox'],
	[/CriOS\/|Chrome\/|Chromium\//, 'Chrome'],
	[/Safari\//, 'Safari']
];

const SYSTEMS: [RegExp, string][] = [
	[/Android/, 'Android'],
	[/iPhone/, 'iPhone'],
	[/iPad/, 'iPad'],
	[/CrOS/, 'ChromeOS'],
	[/Windows/, 'Windows'],
	[/Macintosh|Mac OS X/, 'Mac'],
	[/Linux/, 'Linux']
];

export function deviceOf(userAgent: string | null | undefined): string {
	if (!userAgent) return 'Aparato desconocido';
	const browser = BROWSERS.find(([re]) => re.test(userAgent))?.[1];
	const system = SYSTEMS.find(([re]) => re.test(userAgent))?.[1];
	if (browser && system) return `${browser} en ${system}`;
	return browser ?? system ?? 'Aparato desconocido';
}
