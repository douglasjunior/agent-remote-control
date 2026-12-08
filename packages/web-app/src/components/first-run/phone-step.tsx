import { RemoteAccessForm } from '../server-settings/remote-access-form.js';
import { RemotePairing } from '../server-settings/remote-pairing.js';
import { useRemoteLink } from '../share/remote-link-provider.js';


/**
 * Turns remote access on and pairs a phone with the QR code. Once the link exists, the code is the same as in
 * Settings › Network.
 */
export function PhoneStep() {
  const link = useRemoteLink();

  return (
    <div className="flex flex-col gap-3">
      <RemoteAccessForm id="first-run-phone" />
      {typeof link === 'string' && (
        <div className="rounded-xl bg-card ring-1 ring-foreground/10">
          <RemotePairing />
        </div>
      )}
    </div>
  );
}
