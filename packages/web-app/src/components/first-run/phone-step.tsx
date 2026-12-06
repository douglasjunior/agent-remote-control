import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { RemoteAccessForm } from '../server-settings/remote-access-form.js';
import { RemotePairing } from '../server-settings/remote-pairing.js';
import { useRemoteLink } from '../share/use-remote-link.js';


/** The id of the step's form, so the wizard's Next button can submit it. */
export const PHONE_FORM_ID = 'first-run-phone';

type PhoneStepProps = {
  /** The address typed and not saved, kept by the wizard so it outlives the step. */
  readonly typed: string | null;
  readonly onType: (address: string) => void;
  readonly onSettled: (saved: boolean) => void;
  readonly onSavingChange: (saving: boolean) => void;
};

/**
 * Turns remote access on and pairs a phone with the QR code. Once the link exists, the code is the same as in
 * Settings › Network.
 */
export function PhoneStep({ typed, onType, onSettled, onSavingChange }: PhoneStepProps) {
  const { t } = useTranslation('access');
  const [saves, setSaves] = useState(0);
  const link = useRemoteLink(saves);

  if (typeof link === 'string') {
    return (
      <div className="rounded-xl bg-card ring-1 ring-foreground/10">
        <RemotePairing refreshOn={saves} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t('firstRun.phoneStep.intro')}</p>
      <RemoteAccessForm
        id={PHONE_FORM_ID}
        typed={typed}
        onType={onType}
        onSavingChange={onSavingChange}
        onSettled={(saved) => {
          if (saved) {
            setSaves(count => count + 1);
          }
          onSettled(saved);
        }}
      />
    </div>
  );
}
