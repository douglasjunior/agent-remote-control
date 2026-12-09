import type { RequirementInstallName, RequirementsReport } from '@agent-remote-control/protocol/requirements';
import { useCallback, useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { i18n } from '../../i18n/i18n.js';
import { serverText } from '../../i18n/server-message.js';


export type RequirementInstallState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'starting' }
  | { readonly kind: 'started' }
  | { readonly kind: 'failed'; readonly error: string };

export type Requirements = {
  /** `null` until the server answers. */
  readonly report: RequirementsReport | null;
  readonly install: RequirementInstallState;
  readonly startInstall: (name: RequirementInstallName) => void;
  /** Reads the user's `PATH` again, which finds what an installer finished meanwhile. */
  readonly checkAgain: () => void;
};

/** What the server needs from its machine, asked for while `enabled` and the connection is open. */
export function useRequirements(enabled: boolean): Requirements {
  const { connection, status } = useConnection();
  const [report, setReport] = useState<RequirementsReport | null>(null);
  const [install, setInstall] = useState<RequirementInstallState>({ kind: 'idle' });

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'requirements') {
      const { type: _type, ...next } = event;
      setReport(next);
    } else if (event.type === 'requirements.install') {
      setInstall(event.state === 'started' ? { kind: 'started' } : { kind: 'failed', error: event.error === undefined ? i18n.t('requirements.installFailed', { ns: 'access' }) : serverText(event.error, event) });
    }
  }), [connection]);

  useEffect(() => {
    if (enabled && status === 'open') {
      connection.send({ type: 'requirements.get' });
    }
  }, [connection, status, enabled]);

  const startInstall = useCallback((name: RequirementInstallName) => {
    setInstall({ kind: 'starting' });
    connection.send({ type: 'requirements.install', name });
  }, [connection]);

  const checkAgain = useCallback(() => connection.send({ type: 'requirements.get', refresh: true }), [connection]);

  return { report, install, startInstall, checkAgain };
}
