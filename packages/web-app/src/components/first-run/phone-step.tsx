import { SETTING_SCHEMAS } from '@agent-remote-control/protocol/settings';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useConnection } from '../../connection/connection-context.js';
import { issueText, serverText } from '../../i18n/server-message.js';
import { randomId } from '../../lib/random-id.js';
import { RemotePairing } from '../server-settings/remote-pairing.js';
import { useRemoteLink } from '../share/use-remote-link.js';
import { Button } from '../ui/button.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';


/**
 * Turns remote access on with the signaling server in the field, which starts with the address the server uses, and
 * pairs a phone with the QR code. Once the link exists, the code is the same as in Settings › Network.
 */
export function PhoneStep() {
  const { t } = useTranslation('access');
  const { connection, status } = useConnection();
  const [saves, setSaves] = useState(0);
  const link = useRemoteLink(saves);
  const [typed, setTyped] = useState<string | null>(null);
  const [current, setCurrent] = useState('');
  const url = typed ?? current;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<string | null>(null);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'settings') {
      const view = event.settings.find(setting => setting.key === 'REMOTE_URL');
      setCurrent(view?.kind === 'text' ? view.value : '');
      return;
    }
    if (event.type !== 'settings.result' || event.requestId !== pending.current) {
      return;
    }
    pending.current = null;
    setSaving(false);
    if (event.ok) {
      setSaves(count => count + 1);
    } else {
      setError(serverText(event.error, event));
    }
  }), [connection]);

  useEffect(() => {
    if (status === 'open') {
      connection.send({ type: 'settings.get' });
    }
  }, [connection, status]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = SETTING_SCHEMAS.REMOTE_URL.safeParse(url);
    if (!parsed.success || parsed.data === '') {
      setError(parsed.success ? t('firstRun.phoneStep.enterAddress') : issueText(parsed.error.issues[0]!.message));
      return;
    }
    const requestId = randomId();
    pending.current = requestId;
    setSaving(true);
    setError(null);
    connection.send({ type: 'settings.set', requestId, changes: { REMOTE_ENABLED: true, REMOTE_URL: parsed.data } });
  };

  if (typeof link === 'string') {
    return (
      <div className="rounded-xl bg-card ring-1 ring-foreground/10">
        <RemotePairing refreshOn={saves} />
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {t('firstRun.phoneStep.intro')}
      </p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="first-run-remote-url">{t('firstRun.phoneStep.server')}</Label>
        <Input
          id="first-run-remote-url"
          value={url}
          onChange={event => setTyped(event.target.value)}
          placeholder="https://arc.example.com"
          disabled={saving}
          aria-invalid={error !== null}
        />
        {error !== null && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </div>
      <Button type="submit" className="self-start" disabled={saving}>{t('firstRun.phoneStep.turnOn')}</Button>
    </form>
  );
}
