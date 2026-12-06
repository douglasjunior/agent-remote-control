import { DesktopStartupGate } from '@agent-remote-control/web-app/components/desktop/desktop-startup-gate.js';
import { ConnectionProvider } from '@agent-remote-control/web-app/connection/connection-context.js';
import { createAppConnection } from '@agent-remote-control/web-app/connection/create-server-connection.js';
import { initializeI18n } from '@agent-remote-control/web-app/i18n/i18n.js';
import { routes } from '@agent-remote-control/web-app/router.js';
import { ThemeProvider } from '@agent-remote-control/web-app/theme/theme-provider.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import '@agent-remote-control/web-app/index.css';


// The development menu's "Toggle React Grab" flips this flag and reloads the window.
if (import.meta.env.DEV && localStorage.getItem('arc:react-grab-disabled') !== '1') {
  void import('react-grab');
}

const app = createAppConnection('server')!;

initializeI18n();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ConnectionProvider connection={app.connection}>
        <DesktopStartupGate>
          <RouterProvider router={createBrowserRouter(routes, { basename: app.basename })} />
        </DesktopStartupGate>
      </ConnectionProvider>
    </ThemeProvider>
  </StrictMode>,
);
