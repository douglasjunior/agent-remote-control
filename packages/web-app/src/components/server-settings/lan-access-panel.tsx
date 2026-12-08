import { useTranslation } from 'react-i18next';

import { useHost } from '../../host/host-context.js';
import { QrCodeLink } from '../share/qr-code-link.js';

import { useLanAccess } from './use-lan-access.js';


type LanAccessProps = {
  /** A listen address saved since the server started, which applies on restart. */
  readonly pending: boolean;
};

/**
 * The links devices of the local network open, under the listen address of Settings › Network. They carry the access
 * token, so only a page on the server's machine asks for them, and the server answers no other.
 */
export function LanAccessPanel(props: LanAccessProps) {
  const { onServerMachine } = useHost();
  return onServerMachine ? <LanAccessDetails {...props} /> : null;
}

/**
 * What the server listens on now, whatever was saved since. `HOST` offers two values, so a pending change always flips
 * the one in effect.
 */
function LanAccessDetails({ pending }: LanAccessProps) {
  const { t } = useTranslation('settings');
  const access = useLanAccess();

  if (access?.state === 'loopback') {
    return pending ? <Note>{t('lanAccess.opensAfterRestart')}</Note> : null;
  }
  if (access?.state !== 'network') {
    return null;
  }

  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      {access.links.length === 0
        ? <p className="text-[13px] leading-snug text-muted-foreground">{t('lanAccess.noAddress')}</p>
        : (
          <>
            <p className="text-[13px] leading-snug text-muted-foreground">{t('lanAccess.hint', { count: access.links.length })}</p>
            <ul className="flex flex-col gap-3">
              {access.links.map(link => <LanLink key={link} link={link} />)}
            </ul>
          </>
        )}
      {pending && <p className="text-[13px] leading-snug text-attention">{t('lanAccess.closesAfterRestart')}</p>}
    </div>
  );
}

function Note({ children }: { readonly children: string }) {
  return <p className="px-4 py-4 text-[13px] leading-snug text-muted-foreground">{children}</p>;
}

/** The address and port as the row's name; the token stays inside the copied link and the code. */
function LanLink({ link }: { readonly link: string }) {
  const { host } = new URL(link);

  return (
    <li aria-label={host}>
      <QrCodeLink link={link}>
        <span className="font-mono text-[13px] break-all">{host}</span>
      </QrCodeLink>
    </li>
  );
}
