import { describe, expect, test } from 'bun:test';
import { briefingPrompt, plainBriefing, type BriefingFacts } from './briefing-text.ts';

const facts: BriefingFacts = {
	day: 'sábado 6 de diciembre',
	time: '7:05',
	name: 'Ana',
	weather: 'Hoy: 8 a 15 °C, sin lluvia',
	agenda: ['17:00 Dentista (Lucía)'],
	headlines: ['Llueve en Valencia (El País)']
};

describe('the «buenos días» of an alarm (#705)', () => {
	test('the data for the AI', () => {
		const p = briefingPrompt(facts);
		expect(p).toContain('Es para Ana.');
		expect(p).toContain('- 17:00 Dentista (Lucía)');
		expect(p).toContain('Titulares:\n- Llueve en Valencia (El País)');
		expect(briefingPrompt({ ...facts, headlines: [], agenda: [] })).not.toContain('Titulares');
	});

	test('plain, without the AI', () => {
		expect(plainBriefing(facts)).toBe(
			'Buenos días, Ana. Son las 7:05 del sábado 6 de diciembre. Hoy tienes: 17:00 Dentista (Lucía). Titulares: Llueve en Valencia (El País).'
		);
		expect(plainBriefing({ ...facts, name: null, agenda: [], headlines: [] })).toBe(
			'Buenos días. Son las 7:05 del sábado 6 de diciembre. Hoy no hay nada en la agenda.'
		);
	});
});
