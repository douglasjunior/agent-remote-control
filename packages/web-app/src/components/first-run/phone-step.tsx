import { RemoteAccessForm } from '../server-settings/remote-access-form.js';
import { RemotePairing } from '../server-settings/remote-pairing.js';


/**
 * Turns remote access on and pairs a phone with the QR code. Once the link exists, the code is the same as in
 * Settings › Network.
 */
export function PhoneStep() {
  return (
    <div className="flex flex-col gap-3">
      <RemoteAccessForm id="first-run-phone" />
      <div className="rounded-xl bg-card ring-1 ring-foreground/10 empty:hidden">
        <RemotePairing explainWhenOff={false} />
      </div>
    </div>
  );
}
