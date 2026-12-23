import {
  DEFAULT_LANGUAGE,
  languageFromPreferences,
  localeOf as localeOfLanguage,
  SUPPORTED_LANGUAGES,
  supportedLanguageOf,
  type UiLanguage,
} from '@agent-remote-control/protocol/ui-language';

import type { ILanguageStore } from '../host/app-host.js';


/** Each language written in itself, as the language choice lists it. */
export const LANGUAGE_NATIVE_NAMES: Readonly<Record<UiLanguage, string>> = {
  en: 'English',
  pt: 'Português (Brasil)',
  es: 'Español',
};

/**
 * The supported language that `name` names: its code, or its name with or without the region ("Portuguese", "Brazilian
 * Portuguese") in any of the interface languages. `null` for any other text.
 */
export function supportedLanguageNamed(name: string): UiLanguage | null {
  const wanted = name.trim().toLowerCase();
  return SUPPORTED_LANGUAGES.find((language) => {
    const native = LANGUAGE_NATIVE_NAMES[language];
    const viewed = SUPPORTED_LANGUAGES.flatMap((viewer) => {
      const names = new Intl.DisplayNames(localeOfLanguage(viewer), { type: 'language' });
      return [names.of(language), names.of(localeOfLanguage(language))];
    });
    return [language, native, native.split(' (')[0], ...viewed].some(candidate => candidate?.toLowerCase() === wanted);
  }) ?? null;
}

/**
 * A language named in the language the person reads. `name` is whatever the agent language setting holds; text that names
 * no supported language is returned untouched.
 */
export function localizedLanguageName(name: string, uiLanguage: UiLanguage): string {
  const language = supportedLanguageNamed(name);
  return language === null ? name : new Intl.DisplayNames(localeOfLanguage(uiLanguage), { type: 'language' }).of(language) ?? name;
}

export const LANGUAGE_STORAGE_KEY = 'arc.language';

/** The `Intl` locale of a language: dates, numbers and relative times follow the language the person reads. */
export function localeOf(language: string | null | undefined): string {
  return localeOfLanguage(language);
}

/** A browser keeps the interface language in `localStorage`, per origin. */
export const browserLanguageStore: ILanguageStore = {
  read() {
    try {
      return supportedLanguageOf(localStorage.getItem(LANGUAGE_STORAGE_KEY));
    } catch {
      // Blocked storage leaves the language of the browser to apply.
      return null;
    }
  },
  store(language) {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // Blocked storage keeps the choice for this page only.
    }
  },
};

/** The saved choice, else the first preferred language of the browser or the system that ARC is translated into, else English. */
export function resolveActiveLanguage(stored: UiLanguage | null, preferences: readonly string[] = navigator.languages): UiLanguage {
  return stored ?? languageFromPreferences(preferences) ?? DEFAULT_LANGUAGE;
}
