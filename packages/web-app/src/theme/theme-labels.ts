import { useTranslation } from 'react-i18next';

import type { Theme } from './theme-context.js';


/** The name of each theme in the language of the interface. */
export function useThemeLabels(): Readonly<Record<Theme, string>> {
  const { t } = useTranslation();
  return { light: t('theme.light'), dark: t('theme.dark'), system: t('theme.system') };
}
