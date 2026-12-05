import type { DesktopStartupState } from '@agent-remote-control/protocol/desktop-api';
import { useEffect, useState, type ReactNode } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { desktopApi } from '../../lib/desktop-app.js';

import { DesktopStartupScreen, type StartupScreenState } from './desktop-startup-screen.js';


/**
 * In the desktop app, covers the app with a startup screen until the server runs and the page has signed in to it the
 * first time. The app stays mounted underneath, inert, so a path the main process asks for is kept. Elsewhere it shows
 * the app alone.
 */
export function DesktopStartupGate({ children }: { readonly children: ReactNode }) {
  const api = desktopApi();
  const { status } = useConnection();
  const [startup, setStartup] = useState<DesktopStartupState>(() => api?.startupState() ?? { kind: 'ready' });
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => api?.onStartupState(setStartup), [api]);
  if (status === 'open' && !signedIn) {
    setSignedIn(true);
  }

  if (!api) {
    return children;
  }
  const signingIn = startup.kind === 'ready' && !signedIn && (status === 'starting' || status === 'connecting' || status === 'closed');
  const screen: StartupScreenState | null = startup.kind !== 'ready' ? startup : signingIn ? { kind: 'starting' } : null;

  return (
    <>
      <div className="contents" inert={screen !== null}>{children}</div>
      {screen && <DesktopStartupScreen state={screen} connecting={signingIn} onAction={api.startupAction} />}
    </>
  );
}
