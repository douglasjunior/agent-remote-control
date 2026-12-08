import { useTranslation } from 'react-i18next';

import { QrCodeLink } from '../share/qr-code-link.js';
import { useRemoteLink } from '../share/remote-link-provider.js';


/** Pairs a phone with this host: the remote link as a QR code, drawn in the page, so the link, which holds the access token, goes nowhere. */
export function RemotePairing() {
  const { t } = useTranslation('settings');
  const link = useRemoteLink();

  if (link === undefined) {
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
    <div className="px-4 py-4">
      <QrCodeLink link={link}>
        <p className="text-[13px] leading-snug text-muted-foreground">
          {t('remotePairing.hint')}
        </p>
      </QrCodeLink>
    </div>
  );
}
