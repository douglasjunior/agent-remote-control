import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';

import { useAgentAuth } from './agent-auth-provider.js';
import { AgentLoginCard } from './agent-login-card.js';
import { IDLE } from './agent-login-state.js';


const STATUS_LABEL = {
  authenticated: 'Logged in',
  unauthenticated: 'Not logged in',
  unknown: 'Unknown',
} as const;

/**
 * The sign-in of one installed agent CLI: its login state, the button that logs it in and the card of a login in
 * progress. An agent with no CLI login shows nothing.
 */
export function AgentLogins({ agentId }: { readonly agentId: string }) {
  const { agents, loginStates, login, submitCode, cancel } = useAgentAuth();

  if (agents === null) {
    return <p className="text-xs text-muted-foreground">Checking the login…</p>;
  }
  const agent = agents.find(candidate => candidate.agentId === agentId);
  if (!agent) {
    return null;
  }
  const state = loginStates[agentId] ?? IDLE;
  const busy = state.kind !== 'idle' && state.kind !== 'failed';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs text-muted-foreground">{agent.detail}</span>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant={agent.status === 'authenticated' ? 'secondary' : agent.status === 'unknown' ? 'outline' : 'destructive'}>
            {STATUS_LABEL[agent.status]}
          </Badge>
          <Button
            size="sm"
            variant={agent.status === 'authenticated' ? 'outline' : 'default'}
            disabled={busy}
            aria-label={`${agent.status === 'authenticated' ? 'Re-authenticate' : 'Authenticate'} ${agent.displayName}`}
            onClick={() => login(agentId)}
          >
            {agent.status === 'authenticated' ? 'Re-authenticate' : 'Authenticate'}
          </Button>
        </div>
      </div>
      {state.kind === 'failed' && <p role="alert" className="text-sm text-destructive">{state.reason}</p>}
      <AgentLoginCard
        agentName={agent.displayName}
        state={state}
        onSubmitCode={text => submitCode(agentId, text)}
        onCancel={() => cancel(agentId)}
      />
    </div>
  );
}
