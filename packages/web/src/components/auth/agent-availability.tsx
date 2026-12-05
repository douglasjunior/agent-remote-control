import { ExternalLink } from 'lucide-react';

import { Badge } from '../ui/badge.js';
import { Button, buttonVariants } from '../ui/button.js';

import { AgentLogins } from './agent-logins.js';
import { useAgentAvailability } from './use-agent-availability.js';


/**
 * One row per agent: whether its CLI is installed. A missing one links to the vendor's instructions and offers
 * "Check again"; an installed one carries its sign-in. The app installs no CLI.
 */
export function AgentAvailability() {
  const { agents, checkAgain } = useAgentAvailability();

  return (
    <section aria-label="Agents" className="rounded-xl bg-card ring-1 ring-foreground/10">
      {agents === null && <p className="px-4 py-3 text-sm text-muted-foreground">Looking for the agents…</p>}
      <ul className="divide-y">
        {agents?.map(agent => (
          <li key={agent.agentId} className="flex flex-col gap-2 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="truncate text-sm font-medium">{agent.displayName}</span>
              <div className="flex shrink-0 items-center gap-2">
                <Badge variant={agent.installed ? 'secondary' : 'outline'}>{agent.installed ? 'Installed' : 'Not installed'}</Badge>
                {!agent.installed && (
                  <>
                    <a
                      href={agent.instructionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`How to install ${agent.displayName}`}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    >
                      How to install
                      <ExternalLink aria-hidden />
                    </a>
                    <Button type="button" variant="ghost" size="sm" onClick={checkAgain}>Check again</Button>
                  </>
                )}
              </div>
            </div>
            {agent.installed && <AgentLogins agentId={agent.agentId} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
