import { useTranslation } from 'react-i18next';

import { THEMES, type Theme, useTheme } from '../../theme/theme-context.js';
import { useThemeLabels } from '../../theme/theme-labels.js';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.js';


/** The theme of the interface on this device. */
export function ThemeField() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const labels = useThemeLabels();
  const items = THEMES.map(value => ({ value, label: labels[value] }));

  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="min-w-0">
        <p className="text-sm font-medium">{t('theme.label')}</p>
        <p className="text-xs text-muted-foreground">{t('theme.description')}</p>
      </div>
      <Select value={theme} onValueChange={next => setTheme(next as Theme)} items={items}>
        <SelectTrigger aria-label={t('theme.label')} className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </section>
  );
}
