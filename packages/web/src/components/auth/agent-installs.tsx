import { ExternalLink } from 'lucide-react';

import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';

import { useAgentInstalls } from './agent-installs-provider.js';


/** The agent CLIs the server found, with a link to the vendor's install instructions for each missing one. */
export function AgentInstalls() {
  const { agents, checkAgain } = useAgentInstalls();

  return (
    <section aria-labelledby="agent-installs" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 px-1">
        <h4 id="agent-installs" className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Installed agents</h4>
        <Button type="button" variant="ghost" size="xs" onClick={checkAgain}>Check again</Button>
      </div>
      <div className="rounded-xl bg-card ring-1 ring-foreground/10">
        {agents === null && <p className="px-4 py-3 text-sm text-muted-foreground">Looking for the agents…</p>}
        <ul className="divide-y">
          {agents?.map(agent => (
            <li key={agent.agentId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{agent.displayName}</span>
                {agent.installed && agent.version !== undefined && <span className="truncate text-xs text-muted-foreground">{agent.version}</span>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge variant={agent.installed ? 'secondary' : 'outline'}>{agent.installed ? 'Installed' : 'Not installed'}</Badge>
                {!agent.installed && agent.instructionsUrl !== undefined && (
                  <a
                    href={agent.instructionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Install instructions for ${agent.displayName}`}
                    className="inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-4"
                  >
                    Instructions
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
