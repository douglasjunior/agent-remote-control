import { desktopApi } from '../lib/desktop-app.js';


export const SUPPORTED_LANGUAGES = ['en', 'pt', 'es'] as const;

export type UiLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const DEFAULT_LANGUAGE: UiLanguage = 'en';

/** Each language written in itself, as the language choice lists it. */
export const LANGUAGE_NATIVE_NAMES: Readonly<Record<UiLanguage, string>> = {
  en: 'English',
  pt: 'Português (Brasil)',
  es: 'Español',
};

/** The regional locale that `Intl` formats dates and numbers with. */
export const LANGUAGE_LOCALES: Readonly<Record<UiLanguage, string>> = {
  en: 'en-US',
  pt: 'pt-BR',
  es: 'es-ES',
};

export const LANGUAGE_STORAGE_KEY = 'arc.language';

/** The language code of a tag such as `pt-BR`, `en_US.UTF-8` or `ES`, or `null` for an empty one. */
export function normalizeLanguageCode(tag: string | null | undefined): string | null {
  const code = tag?.trim().toLowerCase().split(/[-_.]/)[0];
  return code ? code : null;
}

export function isSupportedLanguage(code: string | null | undefined): code is UiLanguage {
  return SUPPORTED_LANGUAGES.some((language) => language === code);
}

/** The supported language a tag names, or `null`. */
export function supportedLanguageOf(tag: string | null | undefined): UiLanguage | null {
  const code = normalizeLanguageCode(tag);
  return isSupportedLanguage(code) ? code : null;
}

/** The first of the preferred languages (as `navigator.languages` lists them) that ARC is translated into. */
export function languageFromPreferences(tags: readonly string[]): UiLanguage | null {
  for (const tag of tags) {
    const language = supportedLanguageOf(tag);
    if (language) {
      return language;
    }
  }
  return null;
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

/** The `Intl` locale of a language, which also tells dates and numbers the person's region. */
export function localeOf(language: string | null | undefined): string {
  return LANGUAGE_LOCALES[supportedLanguageOf(language) ?? DEFAULT_LANGUAGE];
}
