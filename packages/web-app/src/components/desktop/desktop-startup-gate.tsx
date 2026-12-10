import type { DesktopStartupState, IArcDesktopApi } from '@agent-remote-control/protocol/desktop-api';
import { useEffect, useState, type ReactNode } from 'react';

import { useConnection } from '../../connection/connection-context.js';

import { DesktopStartupScreen, type StartupScreenState } from './desktop-startup-screen.js';


/**
 * Covers the desktop app with a startup screen until the server runs and the page has signed in to it the first time,
 * and with the closing screen while the app stops the server.
 * The app stays mounted underneath, inert, so a path the main process asks for is kept.
 */
export function DesktopStartupGate({ startup: app, children }: {
  readonly startup: Pick<IArcDesktopApi, 'startupState' | 'onStartupState' | 'startupAction'>;
  readonly children: ReactNode;
}) {
  const { status } = useConnection();
  const [startup, setStartup] = useState<DesktopStartupState>(() => app.startupState());
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => app.onStartupState(setStartup), [app]);
  if (status === 'open' && !signedIn) {
    setSignedIn(true);
  }

  const signingIn = startup.kind === 'ready' && !signedIn && (status === 'starting' || status === 'connecting' || status === 'closed');
  const screen: StartupScreenState | null = startup.kind !== 'ready' ? startup : signingIn ? { kind: 'starting' } : null;

  return (
    <>
      <div className="contents" inert={screen !== null}>{children}</div>
      {screen && <DesktopStartupScreen state={screen} connecting={signingIn} onAction={app.startupAction} />}
    </>
  );
}
