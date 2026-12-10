import type { SettingView } from '@agent-remote-control/protocol/settings';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { useHost } from '../../host/host-context.js';
import { AgentAvailability } from '../auth/agent-availability.js';
import { PushNotificationsControl } from '../push/push-notifications-control.js';
import { MachineToolsSection } from '../requirements/machine-tools-section.js';
import { DiscordConnectionTest } from '../server-settings/discord-connection-test.js';
import { LanAccessPanel } from '../server-settings/lan-access-panel.js';
import { RemoteAccessForm } from '../server-settings/remote-access-form.js';
import { RemotePairing } from '../server-settings/remote-pairing.js';
import { SettingField } from '../server-settings/setting-field.js';
import { groupTitle } from '../server-settings/setting-texts.js';
import { SpeechSettingsPanel } from '../speech/speech-settings-panel.js';

import { useServerSettings } from './server-settings-provider.js';
import { SettingsSectionHeader } from './settings-section-header.js';
import { type ServerSectionId, sectionOf, sectionTexts } from './settings-sections.js';
import { ThemeField } from './theme-field.js';
import { UiLanguageField } from './ui-language-field.js';


/** The model is chosen in the Speech panel, whose choice also downloads it. */
const MODEL_KEY = 'STT_MODEL';

/** The two settings of the `remote` group that `RemoteAccessForm` shows and saves, in place of a field each. */
const REMOTE_ACCESS_KEYS: readonly string[] = ['REMOTE_ENABLED', 'REMOTE_URL'];

/** The listen address, which the links of the local network follow right below it. */
const LISTEN_ADDRESS_KEY = 'HOST';

/** The groups in the order their first setting comes from the server. */
function groupsOf(views: readonly SettingView[]): [string, SettingView[]][] {
  const groups = new Map<string, SettingView[]>();
  for (const view of views) {
    groups.set(view.group, [...groups.get(view.group) ?? [], view]);
  }
  return [...groups];
}

/**
 * The settings of one section, by group: each field shows where its value comes from, and a setting that applies on
 * restart says so. The Agents section starts with one row per agent CLI: installed or not, and its sign-in; General
 * lists the machine's tools the projects use. A host that shows notifications itself (the desktop app) has no push
 * control.
 */
export function ServerSettingsSection({ section }: { readonly section: ServerSectionId }) {
  const { views, drafts, checks, saving, saves, restart, discordTest, draft, reset, testDiscord } = useServerSettings();
  const { t } = useTranslation('settings');
  const { nativeNotifications } = useHost();
  const { label, description } = sectionTexts(section);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-5 sm:px-6">
        <SettingsSectionHeader title={label} description={description} />
        {section === 'agents' && <AgentAvailability />}
        {section === 'general' && <UiLanguageField />}
        {section === 'general' && <ThemeField />}
        {section === 'general' && !nativeNotifications && <PushNotificationsControl />}
        {section === 'general' && <MachineToolsSection />}
        {section === 'speech' && <SpeechSettingsPanel />}
        {views === null
          ? <p role="status" className="text-sm text-muted-foreground">{t('hub.loading')}</p>
          : groupsOf(views.filter(view => sectionOf(view) === section && view.key !== MODEL_KEY)).map(([group, members]) => (
            <section key={group} aria-labelledby={`settings-group-${group}`} className="flex flex-col gap-2">
              <h4 id={`settings-group-${group}`} className="px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                {groupTitle(section, group)}
              </h4>
              <div className="divide-y rounded-xl bg-card ring-1 ring-foreground/10">
                {group === 'remote' && (
                  <div className="px-4 py-4">
                    <RemoteAccessForm id="settings-remote-access" />
                  </div>
                )}
                {members.filter(view => !REMOTE_ACCESS_KEYS.includes(view.key)).map((view) => {
                  const check = checks.get(view.key);
                  return (
                    <Fragment key={view.kind === 'secret' ? `${view.key}:${saves}` : view.key}>
                      <SettingField
                        view={view}
                        draft={drafts[view.key]}
                        error={check && !check.ok ? check.error : undefined}
                        disabled={saving}
                        onDraft={value => draft(view.key, value)}
                        onReset={() => reset(view.key)}
                      />
                      {view.key === LISTEN_ADDRESS_KEY && <LanAccessPanel pending={restart.pending.includes(view.key)} />}
                    </Fragment>
                  );
                })}
                {group === 'discord' && <DiscordConnectionTest state={discordTest} onTest={testDiscord} />}
                {group === 'remote' && <RemotePairing />}
              </div>
            </section>
          ))}
        <p className="px-1 text-xs text-muted-foreground">
          {t('hub.overrideNote')}
        </p>
      </div>
    </div>
  );
}
