import { instanceIdFromPath } from '@agent-remote-control/protocol/remote-link';
import { ConnectionProvider } from '@agent-remote-control/web-app/connection/connection-context.js';
import type { HostApp } from '@agent-remote-control/web-app/host/app-host.js';
import { createBrowserApp, createHostedApp } from '@agent-remote-control/web-app/host/browser-host.js';
import { HostProvider } from '@agent-remote-control/web-app/host/host-context.js';
import { initializeI18n } from '@agent-remote-control/web-app/i18n/i18n.js';
import { browserLanguageStore, resolveActiveLanguage } from '@agent-remote-control/web-app/i18n/language.js';
import { HostsHomePage } from '@agent-remote-control/web-app/pages/hosts-home-page.js';
import { RemoteLinkMissingPage } from '@agent-remote-control/web-app/pages/remote-link-missing-page.js';
import { routes } from '@agent-remote-control/web-app/router.js';
import { ThemeProvider } from '@agent-remote-control/web-app/theme/theme-provider.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import '@agent-remote-control/web-app/index.css';


if (import.meta.env.DEV) {
  void import('react-grab');
}

/** The `p2p` build is the hosted web app: its home lists the hosts this browser opened, and `/i/<instance id>` reaches one. */
const hosted = import.meta.env.ARC_TARGET === 'p2p';
const hostedHome = hosted && instanceIdFromPath(location.pathname) === null;
const app: HostApp | null = hostedHome ? null : hosted ? createHostedApp() : createBrowserApp();

initializeI18n(resolveActiveLanguage(browserLanguageStore.read()));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      {hostedHome
        ? <HostsHomePage />
        : app
          ? (
            <HostProvider host={app.host}>
              <ConnectionProvider connection={app.connection}>
                <RouterProvider router={createBrowserRouter(routes, { basename: app.basename })} />
              </ConnectionProvider>
            </HostProvider>
          )
          : <RemoteLinkMissingPage />}
    </ThemeProvider>
  </StrictMode>,
);
