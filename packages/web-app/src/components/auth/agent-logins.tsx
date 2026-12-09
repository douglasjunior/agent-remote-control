import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { serverText } from '../../i18n/server-message.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';

import { useAgentAuth } from './agent-auth-provider.js';
import { AgentLoginCard } from './agent-login-card.js';
import { IDLE } from './agent-login-state.js';


/**
 * The sign-in of one installed agent CLI: its login state, the button that logs it in and the card of a login in
 * progress. An agent with no CLI login shows nothing. While it is on screen it shows that agent's login, so the provider
 * shows no toast of it, and a failure it shows counts as seen.
 */
export function AgentLogins({ agentId }: { readonly agentId: string }) {
  const { t } = useTranslation('access');
  const { agents, loginStates, login, submitCode, cancel, markFailureSeen, showLoginOf } = useAgentAuth();
  const shownState = loginStates[agentId] ?? IDLE;
  const unseenFailure = shownState.kind === 'failed' && !shownState.seen;

  useEffect(() => showLoginOf(agentId), [showLoginOf, agentId]);
  useEffect(() => {
    if (unseenFailure) {
      markFailureSeen(agentId);
    }
  }, [unseenFailure, markFailureSeen, agentId]);

  if (agents === null) {
    return <p className="text-xs text-muted-foreground">{t('agentLogins.checking')}</p>;
  }
  const agent = agents.find(candidate => candidate.agentId === agentId);
  if (!agent) {
    return null;
  }
  const state = loginStates[agentId] ?? IDLE;
  const statusLabel = {
    authenticated: t('agentLogins.loggedIn'),
    unauthenticated: t('agentLogins.notLoggedIn'),
    unknown: t('agentLogins.unknown'),
  }[agent.status];
  const busy = state.kind !== 'idle' && state.kind !== 'failed';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs text-muted-foreground">{agent.detail}</span>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant={agent.status === 'authenticated' ? 'secondary' : agent.status === 'unknown' ? 'outline' : 'destructive'}>
            {statusLabel}
          </Badge>
          <Button
            size="sm"
            variant={agent.status === 'authenticated' ? 'outline' : 'default'}
            disabled={busy}
            aria-label={agent.status === 'authenticated'
              ? t('agentLogins.reauthenticateLabel', { agent: agent.displayName })
              : t('agentLogins.authenticateLabel', { agent: agent.displayName })}
            onClick={() => login(agentId)}
          >
            {agent.status === 'authenticated' ? t('agentLogins.reauthenticate') : t('agentLogins.authenticate')}
          </Button>
        </div>
      </div>
      {state.kind === 'failed' && <p role="alert" className="text-sm text-destructive">{serverText(state.reason, state)}</p>}
      <AgentLoginCard
        agentName={agent.displayName}
        state={state}
        onSubmitCode={text => submitCode(agentId, text)}
        onCancel={() => cancel(agentId)}
      />
    </div>
  );
}
