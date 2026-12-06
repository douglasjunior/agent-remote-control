import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';
import { useTranslation } from 'react-i18next';

import type { TeamRecap } from '../../conversations/group-entries.js';
import { serverText } from '../../i18n/server-message.js';
import { effortLabel } from '../../lib/effort-label.js';
import { formatDuration } from '../../lib/format.js';
import { useAgentDisplayName } from '../auth/agent-auth-provider.js';

import { AgentMessage } from './agent-message.js';
import { Markdown } from './markdown.js';


type AgentResponseEntry = Extract<ConversationEntry, { type: 'agent_response' }>;

export function AgentResponse({ entry, recap, onFocus }: {
  readonly entry: AgentResponseEntry;
  readonly recap?: TeamRecap;
  readonly onFocus: (role: string) => void;
}) {
  const { t } = useTranslation('feed');
  const agentName = useAgentDisplayName(entry.agentInfo?.agentName);
  const footer = entry.agentInfo
    ? [entry.agentInfo.roleName, agentName, entry.agentInfo.modelName, effortLabel(entry.agentInfo.effortId, entry.agentInfo.effortName)]
      .filter(Boolean)
      .join(' · ')
    : null;
  const teamNote = recap ? `${t('agentResponse.agentCount', { count: recap.agents })} · ${formatDuration(recap.totalMs)}` : null;

  return (
    <AgentMessage role="CEO" onFocus={onFocus}>
      {entry.status === 'failed'
        ? (
          <p className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
            {entry.errorMessage === undefined ? t('agentResponse.failed') : serverText(entry.errorMessage, { code: entry.errorCode, params: entry.errorParams })}
          </p>
        )
        : <Markdown text={entry.response} />}
      {entry.status === 'cancelled' && <p className="text-xs text-muted-foreground">{t('agentResponse.cancelled')}</p>}
      {(footer || teamNote) && <p className="mt-1.5 font-mono text-[12.5px] text-muted-foreground">{[footer, teamNote].filter(Boolean).join(' · ')}</p>}
    </AgentMessage>
  );
}
