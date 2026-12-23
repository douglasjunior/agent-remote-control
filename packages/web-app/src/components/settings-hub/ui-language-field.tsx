import { USER_LANGUAGE_KEY } from '@agent-remote-control/protocol/settings';
import { SUPPORTED_LANGUAGES, supportedLanguageOf, type UiLanguage } from '@agent-remote-control/protocol/ui-language';
import { useTranslation } from 'react-i18next';

import { useHost } from '../../host/host-context.js';
import { setUiLanguage } from '../../i18n/i18n.js';
import { LANGUAGE_NATIVE_NAMES, localizedLanguageName, supportedLanguageNamed } from '../../i18n/language.js';
import { Button } from '../ui/button.js';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.js';

import { useServerSettings } from './server-settings-provider.js';


const ITEMS = SUPPORTED_LANGUAGES.map(language => ({ value: language, label: LANGUAGE_NATIVE_NAMES[language] }));

/**
 * The language of the interface on this device. It is separate from the `USER_LANGUAGE` setting, the free text that
 * tells agents which language to write in, so when the two differ the field offers to set the setting to the chosen
 * language; it goes through the settings drafts and is saved with the other changes.
 */
export function UiLanguageField() {
  const { t, i18n } = useTranslation();
  const { views, drafts, draft } = useServerSettings();
  const host = useHost();
  const language = supportedLanguageOf(i18n.language) ?? 'en';
  const agentLanguage = views?.find(view => view.key === USER_LANGUAGE_KEY);
  const current = String(drafts[USER_LANGUAGE_KEY] ?? agentLanguage?.value ?? '').trim();
  const wanted = LANGUAGE_NATIVE_NAMES[language];
  const offerAlign = agentLanguage !== undefined && supportedLanguageNamed(current) !== language;

  return (
    <section className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">{t('language.label')}</p>
          <p className="text-xs text-muted-foreground">{t('language.description')}</p>
        </div>
        <Select
          value={language}
          onValueChange={next => setUiLanguage(next as UiLanguage, host.language)}
          items={ITEMS}
        >
          <SelectTrigger aria-label={t('language.label')} className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ITEMS.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {offerAlign && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {current && <p className="text-xs text-muted-foreground">{t('language.alignAgentsHint', { current: localizedLanguageName(current, language) })}</p>}
          <Button variant="outline" size="sm" onClick={() => draft(USER_LANGUAGE_KEY, wanted)}>
            {t('language.alignAgents', { language: localizedLanguageName(wanted, language) })}
          </Button>
        </div>
      )}
    </section>
  );
}
