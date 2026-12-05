/**
 * The languages the interface, the desktop app's menus and the notifications are translated into, shared by the web app
 * and the desktop app's main process so both resolve a language the same way.
 */

export const SUPPORTED_LANGUAGES = ['en', 'pt', 'es'] as const;

export type UiLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const DEFAULT_LANGUAGE: UiLanguage = 'en';

/** The regional locale that `Intl` formats dates and numbers with. */
export const LANGUAGE_LOCALES: Readonly<Record<UiLanguage, string>> = {
  en: 'en-US',
  pt: 'pt-BR',
  es: 'es-ES',
};

/** The language code of a tag such as `pt-BR`, `en_US.UTF-8` or `ES`, or `null` for an empty one. */
export function normalizeLanguageCode(tag: string | null | undefined): string | null {
  const code = tag?.trim().toLowerCase().split(/[-_.]/)[0];
  return code ? code : null;
}

export function isSupportedLanguage(code: string | null | undefined): code is UiLanguage {
  return SUPPORTED_LANGUAGES.some(language => language === code);
}

/** The supported language a tag names, or `null`. */
export function supportedLanguageOf(tag: string | null | undefined): UiLanguage | null {
  const code = normalizeLanguageCode(tag);
  return isSupportedLanguage(code) ? code : null;
}

/** The first of the preferred languages (as `navigator.languages` or the system's list gives them) that ARC is translated into. */
export function languageFromPreferences(tags: readonly string[]): UiLanguage | null {
  for (const tag of tags) {
    const language = supportedLanguageOf(tag);
    if (language) {
      return language;
    }
  }
  return null;
}

/** The `Intl` locale of a language, which also tells dates and numbers the person's region. */
export function localeOf(language: string | null | undefined): string {
  return LANGUAGE_LOCALES[supportedLanguageOf(language) ?? DEFAULT_LANGUAGE];
}
