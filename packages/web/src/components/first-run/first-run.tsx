import { useState } from 'react';

import { useStoredFlag } from '../../lib/use-stored-flag.js';
import { useAgentAuth } from '../auth/agent-auth-provider.js';
import { NewProjectDialog } from '../projects/new-project-dialog.js';
import { Button } from '../ui/button.js';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.js';

import { AgentStep } from './agent-step.js';
import { PhoneStep } from './phone-step.js';
import { RequirementsStep } from './requirements-step.js';


const STEPS = [
  { title: 'Requirements', description: 'What this computer needs for the agents to work.', Content: RequirementsStep },
  { title: 'Agent', description: 'Pick an agent to do the work, and sign in to it.', Content: AgentStep },
  { title: 'Phone', description: 'Open ARC from your phone, from anywhere.', Content: PhoneStep },
  { title: 'First project', description: 'Start from a template, or skip and just talk to the CEO.', Content: null },
] as const;

/**
 * The first run: a short wizard that opens when the first check of the logins finds no agent signed in, and stays
 * until the user finishes or skips it, even after an agent signs in. Skipping or finishing is remembered in
 * `localStorage`, so it does not open again.
 */
export function FirstRun() {
  const { agents } = useAgentAuth();
  const [dismissed, setDismissed] = useStoredFlag('arc.firstRunDismissed', false);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [projectOpen, setProjectOpen] = useState(false);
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
  const { title, description, Content } = STEPS[step]!;
  const last = step === STEPS.length - 1;

  return (
    <>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <p className="text-xs font-medium text-muted-foreground">{`Step ${step + 1} of ${STEPS.length}`}</p>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {Content === null
            ? (
              <Button
                type="button"
                className="self-start"
                onClick={() => {
                  close();
                  setProjectOpen(true);
                }}
              >
                Create a project
              </Button>
            )
            : <Content />}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>{last ? 'Done' : 'Skip setup'}</Button>
            {step > 0 && <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>Back</Button>}
            {!last && <Button type="button" onClick={() => setStep(step + 1)}>Next</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <NewProjectDialog open={projectOpen} onOpenChange={setProjectOpen} />
    </>
  );
}
