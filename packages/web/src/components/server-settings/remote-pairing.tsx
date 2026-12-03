import { Check, Copy, QrCode } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { Button } from '../ui/button.js';


/**
 * Pairs a phone with this host: the remote link as a QR code, drawn in the page, so the link, which holds the access
 * token, goes nowhere. The code stays hidden until asked for, since anyone who scans it can run the agents.
 */
export function RemotePairing({ refreshOn }: { readonly refreshOn: unknown }) {
  const { connection, status } = useConnection();
  const [link, setLink] = useState<string | null | undefined>(undefined);
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'remote.link') {
      setLink(event.link);
    }
  }), [connection]);

  useEffect(() => {
    if (status === 'open') {
      connection.send({ type: 'remote.link.get' });
    }
  }, [connection, status, refreshOn]);

  if (link === undefined) {
    return null;
  }
  if (link === null) {
    return (
      <p className="px-4 py-4 text-[13px] leading-snug text-muted-foreground">
        To open this server from a phone, turn remote access on and set the address of a signaling server (REMOTE_URL). A QR code appears here once both are set.
      </p>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] leading-snug text-muted-foreground">
          Pair a phone: scan the code with its camera and the page opens already signed in. Anyone who scans it can control your agents, so show it only to yourself.
        </p>
        <div className="flex shrink-0 gap-2 self-end sm:self-auto">
          <Button variant="outline" size="sm" aria-expanded={shown} onClick={() => setShown(current => !current)}>
            <QrCode aria-hidden />
            {shown ? 'Hide QR code' : 'Show QR code'}
          </Button>
          <Button variant="outline" size="sm" onClick={copy}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? 'Copied' : 'Copy link'}
          </Button>
        </div>
      </div>
      {shown && (
        <div className="self-center rounded-xl bg-white p-3">
          <QRCodeSVG value={link} size={208} level="M" role="img" aria-label="QR code with the link to this server" />
        </div>
      )}
    </div>
  );
}
