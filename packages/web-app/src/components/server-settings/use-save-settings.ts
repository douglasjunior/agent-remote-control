import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useConnection } from '../../connection/connection-context.js';
import { serverText } from '../../i18n/server-message.js';
import { randomId } from '../../lib/random-id.js';


type SettingsRequest = (requestId: string) => Extract<ClientCommand, { type: 'settings.set' | 'settings.reset' }>;

type SaveSettings = {
  /** From the request to its `settings.result`. */
  readonly saving: boolean;
  /** The message of the last request the server refused or the connection lost, null once another starts or succeeds. */
  readonly failure: string | null;
  /** Sends the request and calls `onSaved` when the server accepts it. A request still waiting is forgotten. */
  readonly save: (request: SettingsRequest, onSaved?: () => void) => void;
  /** Shows a failure of the caller's own, such as a restart that did not start. */
  readonly fail: (message: string | null) => void;
};

/**
 * The correlation of a `settings.set` or `settings.reset` with its `settings.result` by request id, shared by every
 * place that saves settings. A lost connection ends the wait with a failure, since no result will come.
 */
export function useSaveSettings(): SaveSettings {
  const { t } = useTranslation('settings');
  const { connection, status } = useConnection();
  const pending = useRef<{ readonly requestId: string; readonly onSaved?: () => void } | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => connection.onEvent((event) => {
    if (event.type !== 'settings.result' || event.requestId !== pending.current?.requestId) {
      return;
    }
    const { onSaved } = pending.current;
    pending.current = null;
    setSaving(false);
    if (event.ok) {
      onSaved?.();
    } else {
      setFailure(serverText(event.error, event));
    }
  }), [connection]);

  useEffect(() => {
    if (status !== 'open' && pending.current) {
      pending.current = null;
      setSaving(false);
      setFailure(t('provider.connectionClosed'));
    }
  }, [status, t]);

  const save = useCallback((request: SettingsRequest, onSaved?: () => void) => {
    const requestId = randomId();
    pending.current = { requestId, onSaved };
    setSaving(true);
    setFailure(null);
    connection.send(request(requestId));
  }, [connection]);

  return { saving, failure, save, fail: setFailure };
}
