import { DesktopStartupGate } from '@agent-remote-control/web-app/components/desktop/desktop-startup-gate.js';
import { ConnectionProvider } from '@agent-remote-control/web-app/connection/connection-context.js';
import { createDesktopApp } from '@agent-remote-control/web-app/host/desktop-host.js';
import { HostProvider } from '@agent-remote-control/web-app/host/host-context.js';
import { initializeI18n } from '@agent-remote-control/web-app/i18n/i18n.js';
import { resolveActiveLanguage } from '@agent-remote-control/web-app/i18n/language.js';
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

const app = createDesktopApp(window.arcDesktop);

initializeI18n(resolveActiveLanguage(app.host.language.read()));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <HostProvider host={app.host}>
        <ConnectionProvider connection={app.connection}>
          <DesktopStartupGate startup={app.startup}>
            <RouterProvider router={createBrowserRouter(routes, { basename: app.basename })} />
          </DesktopStartupGate>
        </ConnectionProvider>
      </HostProvider>
    </ThemeProvider>
  </StrictMode>,
);
