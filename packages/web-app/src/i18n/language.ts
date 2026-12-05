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

export const LANGUAGE_STORAGE_KEY = 'arc.language';

/** The `Intl` locale of a language: dates, numbers and relative times follow the language the person reads. */
export function localeOf(language: string | null | undefined): string {
  return localeOfLanguage(language);
}

/** The language the person chose on this device: in the desktop app the one its main process keeps, in a browser `localStorage`. */
export function readStoredLanguage(): UiLanguage | null {
  const desktop = desktopApi();
  return supportedLanguageOf(desktop ? desktop.language() : localStorage.getItem(LANGUAGE_STORAGE_KEY));
}

export function storeLanguage(language: UiLanguage): void {
  const desktop = desktopApi();
  if (desktop) {
    desktop.setLanguage(language);
  } else {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  }
}

/** The saved choice, else the first preferred language of the browser or the system that ARC is translated into, else English. */
export function resolveActiveLanguage(
  stored: UiLanguage | null = readStoredLanguage(),
  preferences: readonly string[] = navigator.languages,
): UiLanguage {
  return stored ?? languageFromPreferences(preferences) ?? DEFAULT_LANGUAGE;
}
