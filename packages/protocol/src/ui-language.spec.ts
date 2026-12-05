import { describe, expect, it } from '@rstest/core';

import { languageFromPreferences, localeOf, normalizeLanguageCode, supportedLanguageOf } from './ui-language.js';


describe('ui-language', () => {
  it('should reduce a tag to its language code', () => {
    expect(normalizeLanguageCode('pt-BR')).toBe('pt');
    expect(normalizeLanguageCode(' en_US.UTF-8 ')).toBe('en');
    expect(normalizeLanguageCode('ES')).toBe('es');
    expect(normalizeLanguageCode('')).toBeNull();
    expect(normalizeLanguageCode(undefined)).toBeNull();
  });

  it('should accept only the languages ARC is translated into', () => {
    expect(supportedLanguageOf('pt-PT')).toBe('pt');
    expect(supportedLanguageOf('fr-FR')).toBeNull();
    expect(supportedLanguageOf(null)).toBeNull();
  });

  it('should take the first preferred language that is supported', () => {
    expect(languageFromPreferences(['fr-FR', 'es-MX', 'pt-BR'])).toBe('es');
    expect(languageFromPreferences(['de', 'ja'])).toBeNull();
    expect(languageFromPreferences([])).toBeNull();
  });

  it('should map a language to its regional locale, English by default', () => {
    expect(localeOf('pt')).toBe('pt-BR');
    expect(localeOf('es-AR')).toBe('es-ES');
    expect(localeOf('xx')).toBe('en-US');
  });
});
