import { instanceIdFromPath } from '@agent-remote-control/protocol/remote-link';
import { ConnectionProvider } from '@agent-remote-control/web-app/connection/connection-context.js';
import { createAppConnection } from '@agent-remote-control/web-app/connection/create-server-connection.js';
import { initializeI18n } from '@agent-remote-control/web-app/i18n/i18n.js';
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

const app = createAppConnection(import.meta.env.ARC_TARGET);
const hostedHome = import.meta.env.ARC_TARGET === 'p2p' && instanceIdFromPath(location.pathname) === null;

initializeI18n();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      {hostedHome
        ? <HostsHomePage />
        : app
          ? (
            <ConnectionProvider connection={app.connection}>
              <RouterProvider router={createBrowserRouter(routes, { basename: app.basename })} />
            </ConnectionProvider>
          )
          : <RemoteLinkMissingPage />}
    </ThemeProvider>
  </StrictMode>,
);
