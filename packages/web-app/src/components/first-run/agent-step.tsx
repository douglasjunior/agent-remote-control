import { useTranslation } from 'react-i18next';

import { AgentAvailability } from '../auth/agent-availability.js';


/** The same agent rows as Settings › Agents: install state, instructions and sign-in. */
export function AgentStep() {
  const { t } = useTranslation('access');
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {t('firstRun.agentStep.hint')}
      </p>
      <AgentAvailability />
    </div>
  );
}
