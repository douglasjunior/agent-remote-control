import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import { CircleAlert, CircleCheck, LoaderCircle, PlugZap } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';

import { serverText } from '../../i18n/server-message.js';
import { Button } from '../ui/button.js';


export type DiscordTestResult = { readonly ok: true; readonly botName: string; readonly guildName?: string } | { readonly ok: false; readonly error: string; readonly code?: string; readonly params?: MessageParams };

export type DiscordTestState = { readonly status: 'idle' | 'testing' } | { readonly status: 'done'; readonly result: DiscordTestResult };

/** Tests the bot token and the server ID in the form, or the saved ones, without saving anything. */
export function DiscordConnectionTest({ state, onTest }: { readonly state: DiscordTestState; readonly onTest: () => void }) {
  const { t } = useTranslation('settings');
  const testing = state.status === 'testing';
  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] leading-snug text-muted-foreground">
          {t('discordTest.hint')}
        </p>
        <Button variant="outline" size="sm" className="shrink-0 self-end sm:self-auto" disabled={testing} onClick={onTest}>
          {testing ? <LoaderCircle aria-hidden className="motion-safe:animate-spin" /> : <PlugZap aria-hidden />}
          {testing ? t('discordTest.testing') : t('discordTest.test')}
        </Button>
      </div>
      {state.status === 'done' && <TestResult result={state.result} />}
    </div>
  );
}

function TestResult({ result }: { readonly result: DiscordTestResult }) {
  const { t } = useTranslation('settings');
  if (!result.ok) {
    return (
      <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        {serverText(result.error, result)}
      </p>
    );
  }
  return (
    <p role="status" className="flex items-start gap-2 rounded-lg bg-[color-mix(in_oklab,var(--good)_12%,var(--card))] px-3 py-2 text-sm">
      <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-good" />
      <span>
        {result.guildName
          ? <Trans t={t} i18nKey="discordTest.connectedInGuild" values={{ bot: result.botName, guild: result.guildName }} components={{ strong: <strong /> }} />
          : <Trans t={t} i18nKey="discordTest.connected" values={{ bot: result.botName }} components={{ strong: <strong /> }} />}
      </span>
    </p>
  );
}
