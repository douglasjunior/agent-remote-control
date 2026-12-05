import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, type UiLanguage } from '@agent-remote-control/protocol/ui-language';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import { resolveActiveLanguage, storeLanguage } from './language.js';
import { rememberLanguageForPush } from './push-language.js';
import { BUNDLED_RESOURCES } from './resources.js';


/**
 * Starts the one i18next instance of the page, synchronously, because every text is bundled: the interface renders
 * translated from its first paint. Calling it again only changes the language.
 */
export function initializeI18n(language: UiLanguage = resolveActiveLanguage()) {
  if (i18n.isInitialized) {
    void i18n.changeLanguage(language);
  } else {
    void i18n.use(initReactI18next).init({
      lng: language,
      resources: BUNDLED_RESOURCES,
      defaultNS: 'common',
      fallbackLng: DEFAULT_LANGUAGE,
      supportedLngs: [...SUPPORTED_LANGUAGES],
      load: 'languageOnly',
      initAsync: false,
      interpolation: { escapeValue: false },
      react: { useSuspense: false },
    });
  }
  document.documentElement.lang = language;
  void rememberLanguageForPush(language);
  return i18n;
}

/** Changes the language of the interface and keeps the choice on this device. */
export function setUiLanguage(language: UiLanguage): void {
  storeLanguage(language);
  initializeI18n(language);
}

export { i18n };
