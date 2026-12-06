import { SETTING_SCHEMAS } from '@agent-remote-control/protocol/settings';
import { type FormEvent, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useConnection } from '../../connection/connection-context.js';
import { issueText, serverText } from '../../i18n/server-message.js';
import { randomId } from '../../lib/random-id.js';
import { Button } from '../ui/button.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';

import { SignalingSuggestion } from './signaling-suggestion.js';
import { useSettingView } from './use-setting-views.js';


type RemoteAccessFormProps = {
  /** The id of the form, so a button elsewhere in the page can submit it. */
  readonly id: string;
  /** What the user typed, `null` while the field shows the address the server uses. Kept by the caller, so it outlives this form. */
  readonly typed: string | null;
  readonly onType: (address: string) => void;
  /** Called when a submit ends: saved, or refused by the check or by the server. */
  readonly onSettled: (saved: boolean) => void;
  /** Called when a save starts and when it ends, so a button elsewhere in the page can wait for it. */
  readonly onSavingChange?: (saving: boolean) => void;
};

/**
 * Turns remote access on with the signaling server the user names, offering the project's own while the address is
 * empty. It is the one place outside Settings that saves the remote access, shared by the first-run wizard and the
 * share dialog.
 */
export function RemoteAccessForm({ id, typed, onType, onSettled, onSavingChange }: RemoteAccessFormProps) {
  const { t } = useTranslation('settings');
  const { connection } = useConnection();
  const current = useSettingView('REMOTE_URL');
  const address = typed ?? (current?.kind === 'text' ? current.value : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<string | null>(null);

  // The callbacks are the caller's inline closures: reading them through an effect event keeps the subscription
  // bound to the connection alone.
  const settle = useEffectEvent((saved: boolean) => {
    onSavingChange?.(false);
    onSettled(saved);
  });
  const abandon = useEffectEvent(() => {
    if (pending.current !== null) {
      pending.current = null;
      onSavingChange?.(false);
    }
  });
  useEffect(() => {
    const unsubscribe = connection.onEvent((event) => {
      if (event.type !== 'settings.result' || event.requestId !== pending.current) {
        return;
      }
      pending.current = null;
      setSaving(false);
      setError(event.ok ? null : serverText(event.error, event));
      settle(event.ok);
    });
    // A save the form leaves behind (the dialog closed) must not keep the caller's button waiting.
    return () => {
      unsubscribe();
      abandon();
    };
  }, [connection]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = SETTING_SCHEMAS.REMOTE_URL.safeParse(address);
    if (!parsed.success || parsed.data === '') {
      setError(parsed.success ? t('remoteAccess.enterAddress') : issueText(parsed.error.issues[0]!.message));
      onSettled(false);
      return;
    }
    const requestId = randomId();
    pending.current = requestId;
    setSaving(true);
    onSavingChange?.(true);
    setError(null);
    connection.send({ type: 'settings.set', requestId, changes: { REMOTE_ENABLED: true, REMOTE_URL: parsed.data } });
  };

  const inputId = `${id}-address`;
  return (
    <form id={id} onSubmit={submit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={inputId}>{t('remoteAccess.label')}</Label>
        <Input
          id={inputId}
          value={address}
          onChange={event => onType(event.target.value)}
          placeholder="https://arc.example.com"
          spellCheck={false}
          disabled={saving}
          aria-invalid={error !== null}
        />
        <p className="text-xs text-muted-foreground">{t('remoteAccess.trust')}</p>
        <SignalingSuggestion address={address} disabled={saving} onUse={onType} />
        {error !== null && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </div>
      <Button type="submit" className="self-start" disabled={saving}>{t('remoteAccess.turnOn')}</Button>
    </form>
  );
}
