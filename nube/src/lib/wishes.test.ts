import { expect, test } from 'bun:test';
import { steamApp } from './wishes.ts';

test('a wish’s Steam app id, only from Steam’s store (#711)', () => {
	expect(steamApp('https://store.steampowered.com/app/1145360/Hades/')).toBe('1145360');
	expect(steamApp('https://store.steampowered.com/app/620')).toBe('620');
	expect(steamApp('https://store.steampowered.com.evil.es/app/620/')).toBeNull();
	expect(steamApp('https://www.amazon.es/dp/B0')).toBeNull();
});
