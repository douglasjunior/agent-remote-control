import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useStoredFlag } from '../../lib/use-stored-flag.js';
import { useAgentAuth } from '../auth/agent-auth-provider.js';
import { NewProjectDialog } from '../projects/new-project-dialog.js';
import { Button } from '../ui/button.js';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.js';

import { AgentStep } from './agent-step.js';
import { PHONE_FORM_ID, PhoneStep } from './phone-step.js';
import { RequirementsStep } from './requirements-step.js';


const PHONE_STEP = 2;

/**
 * The first run: a short wizard that opens when the first check of the logins finds no agent signed in, and stays
 * until the user finishes or skips it, even after an agent signs in. Skipping or finishing is remembered in
 * `localStorage`, so it does not open again.
 */
export function FirstRun() {
  const { t } = useTranslation('access');
  const { agents } = useAgentAuth();
  const [dismissed, setDismissed] = useStoredFlag('arc.firstRunDismissed', false);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [projectOpen, setProjectOpen] = useState(false);
  const [remoteUrl, setRemoteUrl] = useState<string | null>(null);
  const [savingPhone, setSavingPhone] = useState(false);
  const [seenAgents, setSeenAgents] = useState(agents);
  // Only the first answer decides: an agent that signs in during the wizard must not close it.
  if (seenAgents === null && agents !== null) {
    setSeenAgents(agents);
    if (!dismissed && !agents.some(agent => agent.status === 'authenticated')) {
      setOpen(true);
    }
  }

  const close = () => {
    setOpen(false);
    setDismissed(true);
  };
  const steps = [
    { title: t('firstRun.requirements.title'), description: t('firstRun.requirements.description') },
    { title: t('firstRun.agent.title'), description: t('firstRun.agent.description') },
    { title: t('firstRun.phone.title'), description: t('firstRun.phone.description') },
    { title: t('firstRun.project.title'), description: t('firstRun.project.description') },
  ];
  const { title, description } = steps[step]!;
  const last = step === steps.length - 1;
  // While an address is typed and not saved, Next is the submit button of the phone form: the address is saved
  // first, and the step then shows the QR code to pair with.
  const unsavedAddress = step === PHONE_STEP && remoteUrl !== null && remoteUrl.trim() !== '';

  return (
    <>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <p className="text-xs font-medium text-muted-foreground">{t('firstRun.step', { current: step + 1, total: steps.length })}</p>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {step === 0 && <RequirementsStep />}
          {step === 1 && <AgentStep />}
          {step === PHONE_STEP && (
            <PhoneStep
              typed={remoteUrl}
              onType={setRemoteUrl}
              onSettled={(saved) => {
                if (saved) {
                  setRemoteUrl(null);
                }
              }}
              onSavingChange={setSavingPhone}
            />
          )}
          {last && (
            <Button
              type="button"
              className="self-start"
              onClick={() => {
                close();
                setProjectOpen(true);
              }}
            >
              {t('firstRun.project.create')}
            </Button>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>{last ? t('actions.done', { ns: 'common' }) : t('firstRun.skip')}</Button>
            {step > 0 && <Button type="button" variant="outline" disabled={savingPhone} onClick={() => setStep(step - 1)}>{t('actions.back', { ns: 'common' })}</Button>}
            {!last && (
              <Button
                type={unsavedAddress ? 'submit' : 'button'}
                form={unsavedAddress ? PHONE_FORM_ID : undefined}
                disabled={savingPhone}
                onClick={unsavedAddress ? undefined : () => setStep(step + 1)}
              >
                {t('firstRun.next')}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <NewProjectDialog open={projectOpen} onOpenChange={setProjectOpen} />
    </>
  );
}
