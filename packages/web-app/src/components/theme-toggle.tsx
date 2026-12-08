import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { THEMES, useTheme, type Theme } from '../theme/theme-context.js';

import { IconButton } from './icon-button.js';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from './ui/dropdown-menu.js';


const ICONS = { light: Sun, dark: Moon, system: Monitor } as const;

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const { t } = useTranslation();
  const Icon = ICONS[theme];
  const labels = { light: t('theme.light'), dark: t('theme.dark'), system: t('theme.system') };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<IconButton variant="outline" label={t('theme.label')} />}>
        <Icon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={theme} onValueChange={value => setTheme(value as Theme)}>
          {THEMES.map(item => (
            <DropdownMenuRadioItem key={item} value={item}>{labels[item]}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
