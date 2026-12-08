import { QrCode } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../ui/button.js';

import { CopyLinkButton } from './copy-link-button.js';
import { LinkQrCode } from './link-qr-code.js';


/**
 * A link that signs a device in, beside what describes it: a copy button and its QR code, hidden until asked for, since
 * anyone who scans it can run the agents.
 */
export function QrCodeLink({ link, children }: { readonly link: string; readonly children: ReactNode }) {
  const { t } = useTranslation('access');
  const [shown, setShown] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {children}
        <div className="flex shrink-0 gap-2 self-end sm:self-auto">
          <Button variant="outline" size="sm" aria-expanded={shown} onClick={() => setShown(current => !current)}>
            <QrCode aria-hidden />
            {shown ? t('qrCodeLink.hide') : t('qrCodeLink.show')}
          </Button>
          <CopyLinkButton link={link} />
        </div>
      </div>
      {shown && <LinkQrCode link={link} />}
    </div>
  );
}
