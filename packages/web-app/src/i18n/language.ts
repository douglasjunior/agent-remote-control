import {
  DEFAULT_LANGUAGE,
  languageFromPreferences,
  localeOf as localeOfLanguage,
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
 * A language named in the language the person reads. `name` is whatever the agent language setting holds: a code or
 * the name of a supported language in any of the interface languages; any other text is returned untouched.
 */
export function localizedLanguageName(name: string, uiLanguage: UiLanguage): string {
  const wanted = name.trim().toLowerCase();
  const code = (Object.keys(LANGUAGE_NATIVE_NAMES) as UiLanguage[]).find((language) => {
    const names = [
      language, LANGUAGE_NATIVE_NAMES[language], LANGUAGE_NATIVE_NAMES[language].split(' (')[0], ...Object.keys(LANGUAGE_NATIVE_NAMES).map(viewer => (
        new Intl.DisplayNames(localeOfLanguage(viewer), { type: 'language' }).of(language) ?? language
      )),
    ];
    return names.some(candidate => candidate.toLowerCase() === wanted);
  });
  return code ? new Intl.DisplayNames(localeOfLanguage(uiLanguage), { type: 'language' }).of(code) ?? name : name;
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
