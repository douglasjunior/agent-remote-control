import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';
import { useTranslation } from 'react-i18next';

import { serverText } from '../../i18n/server-message.js';
import { Button } from '../ui/button.js';

import { AgentMessage } from './agent-message.js';
import { EntryCountdown } from './entry-countdown.js';


type RetryEntry = Extract<ConversationEntry, { type: 'retry' }>;

/** A failure of the CEO, with the time the next attempt happens at and the choice to take it now or give up while the wait lasts. */
export function RetryCard({ entry, onFocus, onRetryNow, onStopRetrying }: {
  readonly entry: RetryEntry;
  readonly onFocus: (role: string) => void;
  readonly onRetryNow: () => void;
  readonly onStopRetrying: () => void;
}) {
  const { t } = useTranslation('feed');
  return (
    <AgentMessage role="CEO" roleName={entry.roleName} onFocus={onFocus}>
      <div data-retry-id={entry.id} className="flex flex-col gap-3 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm">
        <p className="text-destructive [overflow-wrap:anywhere]">{serverText(entry.errorMessage, { code: entry.errorCode, params: entry.errorParams })}</p>
        {!entry.closed && (
          <>
            <EntryCountdown timeout={entry.timeout} label={t('retryCard.timeLeft')} description={t('retryCard.trying', { attempt: entry.attempt })} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={onRetryNow}>{t('retryCard.retryNow')}</Button>
              <Button size="sm" variant="outline" onClick={onStopRetrying}>{t('retryCard.stop')}</Button>
            </div>
          </>
        )}
      </div>
    </AgentMessage>
  );
}
