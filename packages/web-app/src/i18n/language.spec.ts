import { afterEach, describe, expect, it, rs } from '@rstest/core';

import { fakeDesktopApi } from '../test/fake-desktop-api.js';

import { LANGUAGE_STORAGE_KEY, localeOf, readStoredLanguage, resolveActiveLanguage, storeLanguage } from './language.js';


describe('language', () => {
  afterEach(() => {
    localStorage.clear();
    delete window.arcDesktop;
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

  it('should read the browser languages and the saved choice by default', () => {
    expect(resolveActiveLanguage()).toBe('en');
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'pt');
    expect(resolveActiveLanguage()).toBe('pt');
  });

  it('should keep the choice in localStorage in a browser and ignore an unknown value', () => {
    expect(readStoredLanguage()).toBeNull();
    storeLanguage('es');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('es');
    expect(readStoredLanguage()).toBe('es');
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'fr');
    expect(readStoredLanguage()).toBeNull();
  });

  it('should carry on when the browser blocks its storage', () => {
    rs.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    rs.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(readStoredLanguage()).toBeNull();
    expect(() => storeLanguage('pt')).not.toThrow();
    rs.restoreAllMocks();
  });

  it('should keep the choice in the desktop app through its bridge', () => {
    const desktop = fakeDesktopApi({ language: 'pt' });
    window.arcDesktop = desktop;
    expect(readStoredLanguage()).toBe('pt');
    storeLanguage('es');
    expect(desktop.languages).toEqual(['es']);
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
  });

  it('should format with the regional locale of the language', () => {
    expect(localeOf('pt')).toBe('pt-BR');
    expect(localeOf(undefined)).toBe('en-US');
  });
});
