import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { useHost } from '../../host/host-context.js';
import { useStoredFlag } from '../../lib/use-stored-flag.js';
import { useAgentAuth } from '../auth/agent-auth-provider.js';
import { HOME_PATH, homeFocusState } from '../home/home-paths.js';
import { MachineRequirements } from '../requirements/machine-requirements.js';
import { Button } from '../ui/button.js';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.js';

import { AgentStep } from './agent-step.js';
import { PhoneStep } from './phone-step.js';
import { StartStep } from './start-step.js';


type StepId = 'requirements' | 'agent' | 'phone' | 'start';

/**
 * The first run: a short wizard that opens when the first check of the logins finds no agent signed in, and stays
 * until the user finishes or skips it, even after an agent signs in. Skipping or finishing is remembered in
 * `localStorage`, so it does not open again. The Phone step pairs another device with this computer, so a page that
 * is not on the server's computer (the phone itself, say) skips it.
 */
export function FirstRun() {
  const { agents } = useAgentAuth();
  // The wizard mounts with the first answer, which alone decides whether it opens.
  return agents === null ? null : <FirstRunWizard signedIn={agents.some(agent => agent.status === 'authenticated')} />;
}

function FirstRunWizard({ signedIn }: { readonly signedIn: boolean }) {
  const { t } = useTranslation('access');
  const [dismissed, setDismissed] = useStoredFlag('arc.firstRunDismissed', false);
  const [open, setOpen] = useState(!dismissed && !signedIn);
  const [step, setStep] = useState(0);
  const navigate = useNavigate();
  const { onServerMachine } = useHost();

  const close = () => {
    setOpen(false);
    setDismissed(true);
  };
  const startWith = (text: string) => {
    close();
    void navigate(HOME_PATH, { state: homeFocusState(text) });
  };
  const steps: { readonly id: StepId; readonly title: string; readonly description: string }[] = [
    {
      id: 'requirements',
      title: t('firstRun.requirements.title'),
      description: onServerMachine ? t('firstRun.requirements.description') : t('firstRun.requirements.descriptionElsewhere'),
    },
    { id: 'agent', title: t('firstRun.agent.title'), description: t('firstRun.agent.description') },
    ...(onServerMachine ? [{ id: 'phone' as const, title: t('firstRun.phone.title'), description: t('firstRun.phone.description') }] : []),
    { id: 'start', title: t('firstRun.start.title'), description: t('firstRun.start.description') },
  ];
  const { id, title, description } = steps[step]!;
  const last = step === steps.length - 1;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <p className="text-xs font-medium text-muted-foreground">{t('firstRun.step', { current: step + 1, total: steps.length })}</p>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {id === 'requirements' && <MachineRequirements />}
        {id === 'agent' && <AgentStep />}
        {id === 'phone' && <PhoneStep />}
        {id === 'start' && <StartStep onChoose={startWith} />}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={close}>{last ? t('actions.done', { ns: 'common' }) : t('firstRun.skip')}</Button>
          {step > 0 && <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>{t('actions.back', { ns: 'common' })}</Button>}
          {!last && <Button type="button" onClick={() => setStep(step + 1)}>{t('firstRun.next')}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
