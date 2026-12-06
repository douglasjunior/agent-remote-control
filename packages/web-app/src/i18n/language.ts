import {
  DEFAULT_LANGUAGE,
  languageFromPreferences,
  localeOf as localeOfLanguage,
  supportedLanguageOf,
  type UiLanguage,
} from '@agent-remote-control/protocol/ui-language';

import { desktopApi } from '../lib/desktop-app.js';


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

/** The language of this device: in the desktop app the one its main process resolved, in a browser the saved choice in `localStorage`. */
export function readStoredLanguage(): UiLanguage | null {
  const desktop = desktopApi();
  if (desktop) {
    return supportedLanguageOf(desktop.language());
  }
  try {
    return supportedLanguageOf(localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    // Blocked storage leaves the language of the browser to apply.
    return null;
  }
}

export function storeLanguage(language: UiLanguage): void {
  const desktop = desktopApi();
  if (desktop) {
    desktop.setLanguage(language);
    return;
  }
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Blocked storage keeps the choice for this page only.
  }
}

/** The saved choice, else the first preferred language of the browser or the system that ARC is translated into, else English. */
export function resolveActiveLanguage(
  stored: UiLanguage | null = readStoredLanguage(),
  preferences: readonly string[] = navigator.languages,
): UiLanguage {
  return stored ?? languageFromPreferences(preferences) ?? DEFAULT_LANGUAGE;
}
