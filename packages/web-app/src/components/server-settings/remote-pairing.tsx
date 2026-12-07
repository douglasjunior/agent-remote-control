import { QrCode } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CopyLinkButton } from '../share/copy-link-button.js';
import { useRemoteLink } from '../share/remote-link-provider.js';
import { RemoteQrCode } from '../share/remote-qr-code.js';
import { Button } from '../ui/button.js';


/**
 * Pairs a phone with this host: the remote link as a QR code, drawn in the page, so the link, which holds the access
 * token, goes nowhere. The code stays hidden until asked for, since anyone who scans it can run the agents.
 */
export function RemotePairing({ explainWhenOff = true }: {
  /** Whether a missing link says why, or leaves nothing to show. */
  readonly explainWhenOff?: boolean;
}) {
  const { t } = useTranslation('settings');
  const link = useRemoteLink();
  const [shown, setShown] = useState(false);

  if (link === undefined || (link === null && !explainWhenOff)) {
    return null;
  }
  if (link === null) {
    return (
      <p className="px-4 py-4 text-[13px] leading-snug text-muted-foreground">
        {t('remotePairing.unavailable')}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] leading-snug text-muted-foreground">
          {t('remotePairing.hint')}
        </p>
        <div className="flex shrink-0 gap-2 self-end sm:self-auto">
          <Button variant="outline" size="sm" aria-expanded={shown} onClick={() => setShown(current => !current)}>
            <QrCode aria-hidden />
            {shown ? t('remotePairing.hide') : t('remotePairing.show')}
          </Button>
          <CopyLinkButton link={link} />
        </div>
      </div>
      {shown && <RemoteQrCode link={link} />}
    </div>
  );
}
