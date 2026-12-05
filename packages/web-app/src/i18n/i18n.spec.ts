import { afterEach, describe, expect, it } from '@rstest/core';

import { i18n, initializeI18n, setUiLanguage } from './i18n.js';
import { LANGUAGE_STORAGE_KEY } from './language.js';
import { buildResources } from './resources.js';


describe('i18n', () => {
  afterEach(() => {
    localStorage.clear();
    delete (i18n.store.data.en!.common as Record<string, unknown>).onlyInEnglish;
  });

  it('should start in the language it is given and mark the page with it', () => {
    initializeI18n('pt');
    expect(i18n.language).toBe('pt');
    expect(document.documentElement.lang).toBe('pt');
    expect(i18n.t('actions.cancel')).toBe('Cancelar');
  });

  it('should switch the language of the running instance and save the choice', () => {
    setUiLanguage('es');
    expect(i18n.t('actions.cancel')).toBe('Cancelar');
    expect(i18n.t('actions.save')).toBe('Guardar');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('es');
    setUiLanguage('en');
    expect(i18n.t('actions.save')).toBe('Save');
  });

  it('should show the English text of a key a language lacks', () => {
    i18n.addResource('en', 'common', 'onlyInEnglish', 'Only in English');
    initializeI18n('pt');
    expect(i18n.t('onlyInEnglish' as 'actions.add')).toBe('Only in English');
  });

  it('should resolve the language from the saved choice when none is given', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'es');
    initializeI18n();
    expect(i18n.language).toBe('es');
  });

  it('should build the resources of each language and namespace from the locale files', () => {
    const resources = buildResources({
      '../locales/en/common.json': { default: { a: 'A' } },
      '../locales/pt/common.json': { default: { a: 'Á' } },
      '../locales/fr/common.json': { default: { a: 'À' } },
      '../elsewhere.json': { default: { a: 'X' } },
    });
    expect(resources).toEqual({ en: { common: { a: 'A' } }, pt: { common: { a: 'Á' } }, es: {} });
  });
});
