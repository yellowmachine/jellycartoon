import { expect, mock, test } from 'bun:test';

// Only for readDeliveryDay itself, not tried here.
mock.module('#lib/server/family-settings.ts', () => ({ openRouterKey: async () => null }));
mock.module('#lib/server/openrouter.ts', () => ({
	completeJson: async () => ({}),
	sayableError: (m: string) => m
}));
const { dayFromAnswer } = await import('./delivery-analysis.ts');

test('the AI’s day only if it is a day, and a near one', () => {
	const today = '2026-12-07';
	expect(dayFromAnswer({ day: '2026-12-10' }, today)).toBe('2026-12-10');
	expect(dayFromAnswer({ day: ' 2026-12-01 ' }, today)).toBe('2026-12-01');
	expect(dayFromAnswer({ day: '' }, today)).toBeNull();
	expect(dayFromAnswer({ day: 'el jueves' }, today)).toBeNull();
	expect(dayFromAnswer({ day: '2027-12-10' }, today)).toBeNull();
	expect(dayFromAnswer({ day: '2026-10-01' }, today)).toBeNull();
	expect(dayFromAnswer(null, today)).toBeNull();
});
