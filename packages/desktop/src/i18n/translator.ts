import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, type UiLanguage } from '@agent-remote-control/protocol/ui-language';
import { createInstance, type i18n as I18n, type ParseKeys } from 'i18next';

import { en } from './locales/en.js';
import { es } from './locales/es.js';
import { pt } from './locales/pt.js';


export type TextKey = ParseKeys<'desktop'>;
export type TextParams = Readonly<Record<string, string | number>>;

/** Turns a key of the main process's texts into the text of the language in use. */
export type Translate = (key: TextKey, params?: TextParams) => string;

/**
 * The texts the main process shows (menus, tray, dialogs, native notifications) in the language the person chose or, until
 * they choose, the system's. The renderer keeps its own copy of the language; the two meet in the preferences.
 */
export class Translator {
  private readonly instance: I18n = createInstance();
  private readonly listeners = new Set<(language: UiLanguage) => void>();
  private current: UiLanguage;

  constructor(language: UiLanguage) {
    this.current = language;
    void this.instance.init({
      lng: language,
      resources: { en: { desktop: en }, pt: { desktop: pt }, es: { desktop: es } },
      defaultNS: 'desktop',
      fallbackLng: DEFAULT_LANGUAGE,
      supportedLngs: [...SUPPORTED_LANGUAGES],
      initAsync: false,
      interpolation: { escapeValue: false },
    });
  }

  get language(): UiLanguage {
    return this.current;
  }

  /** The text of a key in the language in use. */
  readonly t: Translate = (key, params) => this.instance.t(key, { ...params });

  setLanguage(language: UiLanguage): void {
    if (language === this.current) {
      return;
    }
    this.current = language;
    void this.instance.changeLanguage(language);
    this.listeners.forEach(listener => listener(language));
  }

  /** Called with the new language every time it changes; the menus rebuild themselves from it. */
  onChange(listener: (language: UiLanguage) => void): void {
    this.listeners.add(listener);
  }
}
