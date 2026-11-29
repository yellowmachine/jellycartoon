import { describe, expect, test } from 'bun:test';
import {
	answeredLanguages,
	answerLanguage,
	hearingLanguage,
	heardLanguages,
	languageLine,
	ownLanguage,
	saidIn,
	withAnswerLanguage
} from './satellite-language.ts';

describe('idiomas del satélite (#647)', () => {
	test('sin nada guardado, o con basura, español', () => {
		expect(heardLanguages(null)).toEqual(['es']);
		expect(heardLanguages(['de', 7])).toEqual(['es']);
		expect(heardLanguages(['fr', 'es', 'fr'])).toEqual(['es', 'fr']);
		expect(heardLanguages(['it', 'en'])).toEqual(['en', 'it']);
	});

	test('con un solo idioma, contesta en ese y se oye en ese', () => {
		expect(answerLanguage('auto', ['en'])).toBe('en');
		expect(answerLanguage('es', ['en'])).toBe('en');
		expect(hearingLanguage(['en'])).toBe('en');
	});

	test('con varios, se adivina al oír; contesta en uno de ellos o como le hablen', () => {
		expect(hearingLanguage(['es', 'en'])).toBeNull();
		expect(answerLanguage('en', ['es', 'en'])).toBe('en');
		expect(answerLanguage('fr', ['es', 'en'])).toBe('auto');
		expect(answerLanguage('auto', ['es', 'en'])).toBe('auto');
	});

	test('en español, lo de siempre', () => {
		expect(saidIn('es')).toBe('en español');
		expect(saidIn('en')).toContain('in English');
		expect(saidIn('it')).toContain('in italiano');
	});

	test('con cada orden, el idioma otra vez; en español, nada', () => {
		expect(languageLine('es')).toBeNull();
		expect(languageLine('fr')).toContain('Réponds en français');
		expect(languageLine('en')).toContain('Answer in English');
		expect(languageLine('it')).toContain('Rispondi in italiano');
		expect(languageLine('auto')).toContain('rispondi in italiano');
	});

	test('los idiomas con voz: el español siempre, y los de cada uno o todos los que oye', () => {
		expect(answeredLanguages([])).toEqual(['es']);
		expect(
			answeredLanguages([
				{ languages: ['it'], answerLanguage: 'it' },
				{ languages: ['es', 'fr', 'en'], answerLanguage: 'es' }
			])
		).toEqual(['es', 'it']);
		expect(answeredLanguages([{ languages: ['en', 'fr'], answerLanguage: 'auto' }])).toEqual([
			'es',
			'en',
			'fr'
		]);
	});

	test('como le hablen, cada forma de contestar dice también en qué idioma', () => {
		const tool = {
			type: 'function' as const,
			function: {
				name: 'answer',
				description: 'La respuesta',
				parameters: {
					type: 'object',
					properties: { text: { type: 'string' } },
					required: ['text'],
					additionalProperties: false
				}
			}
		};
		const said = withAnswerLanguage(tool, ['es', 'it']);
		expect(said.function.parameters).toMatchObject({
			properties: { text: { type: 'string' }, answer_language: { enum: ['es', 'it'] } },
			required: ['text', 'answer_language'],
			additionalProperties: false
		});
		// The original, untouched: shared by every order.
		expect(tool.function.parameters.required).toEqual(['text']);
	});

	test('lo suyo, en el que contesta; «como le hablen», en el primero que oye', () => {
		expect(ownLanguage(['es', 'fr'], 'fr')).toBe('fr');
		expect(ownLanguage(['es', 'fr'], 'auto')).toBe('es');
		expect(ownLanguage(['en', 'it'], 'auto')).toBe('en');
	});
});
