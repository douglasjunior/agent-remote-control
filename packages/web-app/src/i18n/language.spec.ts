import { afterEach, describe, expect, it, rs } from '@rstest/core';

import { browserLanguageStore, LANGUAGE_STORAGE_KEY, localeOf, localizedLanguageName, resolveActiveLanguage, supportedLanguageNamed } from './language.js';


describe('language', () => {
  it('should name a supported language in the language of the interface', () => {
    expect(localizedLanguageName('English', 'pt')).toBe('inglês');
    expect(localizedLanguageName('english', 'es')).toBe('inglés');
    expect(localizedLanguageName('Português (Brasil)', 'es')).toBe('portugués');
    expect(localizedLanguageName('espanhol', 'en')).toBe('Spanish');
    expect(localizedLanguageName(' pt ', 'pt')).toBe('português');
  });

  it('should leave the name of a language it does not know as written', () => {
    expect(localizedLanguageName('Klingon', 'pt')).toBe('Klingon');
  });

  it.each([
    ['Brazilian Portuguese', 'pt'],
    [' portuguese ', 'pt'],
    ['Português (Brasil)', 'pt'],
    ['Português', 'pt'],
    ['ES', 'es'],
    ['inglês', 'en'],
    ['American English', 'en'],
    ['Klingon', null],
    ['', null],
  ])('should recognize %s as %s', (name, language) => {
    expect(supportedLanguageNamed(name)).toBe(language);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should follow the first supported language of the browser when nothing is saved', () => {
    expect(resolveActiveLanguage(null, ['fr-FR', 'pt-BR', 'es'])).toBe('pt');
    expect(resolveActiveLanguage(null, ['es-MX'])).toBe('es');
  });

  it('should fall back to English for languages ARC is not translated into', () => {
    expect(resolveActiveLanguage(null, ['de-DE', 'ja'])).toBe('en');
    expect(resolveActiveLanguage(null, [])).toBe('en');
  });

  it('should prefer the saved choice over the browser languages', () => {
    expect(resolveActiveLanguage('es', ['pt-BR'])).toBe('es');
  });

  it('should read the languages of the browser by default', () => {
    expect(resolveActiveLanguage(null)).toBe('en');
  });

  it('should keep the choice in localStorage in a browser and ignore an unknown value', () => {
    expect(browserLanguageStore.read()).toBeNull();
    browserLanguageStore.store('es');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('es');
    expect(browserLanguageStore.read()).toBe('es');
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'fr');
    expect(browserLanguageStore.read()).toBeNull();
  });

  it('should carry on when the browser blocks its storage', () => {
    rs.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    rs.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(browserLanguageStore.read()).toBeNull();
    expect(() => browserLanguageStore.store('pt')).not.toThrow();
    rs.restoreAllMocks();
  });

  it('should format with the regional locale of the language', () => {
    expect(localeOf('pt')).toBe('pt-BR');
    expect(localeOf(undefined)).toBe('en-US');
  });
});
