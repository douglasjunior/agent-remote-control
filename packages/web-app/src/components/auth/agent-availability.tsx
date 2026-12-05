import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Badge } from '../ui/badge.js';
import { Button, buttonVariants } from '../ui/button.js';

import { AgentLogins } from './agent-logins.js';
import { useAgentAvailability } from './use-agent-availability.js';


/**
 * One row per agent: whether its CLI is installed. A missing one links to the vendor's instructions and offers
 * "Check again"; an installed one carries its sign-in. The app installs no CLI.
 */
export function AgentAvailability() {
  const { t } = useTranslation('access');
  const { agents, checkAgain } = useAgentAvailability();

  return (
    <section aria-label={t('agentAvailability.label')} className="rounded-xl bg-card ring-1 ring-foreground/10">
      {agents === null && <p className="px-4 py-3 text-sm text-muted-foreground">{t('agentAvailability.looking')}</p>}
      <ul className="divide-y">
        {agents?.map(agent => (
          <li key={agent.agentId} className="flex flex-col gap-2 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="truncate text-sm font-medium">{agent.displayName}</span>
              <div className="flex shrink-0 items-center gap-2">
                <Badge variant={agent.installed ? 'secondary' : 'outline'}>{agent.installed ? t('agentAvailability.installed') : t('agentAvailability.notInstalled')}</Badge>
                {!agent.installed && (
                  <>
                    <a
                      href={agent.instructionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t('agentAvailability.howToInstallLabel', { agent: agent.displayName })}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    >
                      {t('agentAvailability.howToInstall')}
                      <ExternalLink aria-hidden />
                    </a>
                    <Button type="button" variant="ghost" size="sm" onClick={checkAgain}>{t('agentAvailability.checkAgain')}</Button>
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
