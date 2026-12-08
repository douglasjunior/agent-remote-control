import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';
import { act, render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { VirtuosoMockContext } from 'react-virtuoso';

import { ConnectionProvider } from '../connection/connection-context.js';
import type { AppHost } from '../host/app-host.js';
import { HostProvider } from '../host/host-context.js';
import { routes } from '../router.js';
import { ThemeProvider } from '../theme/theme-provider.js';

import { FakeServerConnection } from './fake-server-connection.js';
import { browserHost } from './test-host.js';


export type AppHarness = {
  connection: FakeServerConnection;
  router: ReturnType<typeof createMemoryRouter>;
};

export const AT = '2026-01-01T00:00:00.000Z';

export const roleProfiles = [
  { role: 'CEO', roleName: 'CEO', agent: { id: 'codex', name: 'Codex', available: true } },
  { role: 'DEVELOPER', roleName: 'Developer' },
];

export function userEntry(id: string, text = id): ConversationEntry {
  return { id, at: AT, type: 'user_message', text };
}

/** The first run wizard stays out of the way unless a spec asks for it with `firstRun`; the page is a browser's unless `host` says otherwise. */
export function renderApp(path = '/', { firstRun = false, host = browserHost() }: { firstRun?: boolean; host?: AppHost } = {}): AppHarness {
  localStorage.clear();
  if (!firstRun) {
    localStorage.setItem('arc.firstRunDismissed', 'true');
  }
  const connection = new FakeServerConnection();
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <VirtuosoMockContext.Provider value={{ viewportHeight: 100_000, itemHeight: 100 }}>
      <ThemeProvider>
        <HostProvider host={host}>
          <ConnectionProvider connection={connection}>
            <RouterProvider router={router} />
          </ConnectionProvider>
        </HostProvider>
      </ThemeProvider>
    </VirtuosoMockContext.Provider>,
  );
  act(() => connection.emitStatus('open'));
  return { connection, router };
}

export function openConversation(options: { configured?: boolean; entries?: ConversationEntry[]; start?: number; host?: AppHost } = {}): AppHarness {
  const app = renderApp('/c/c1', { host: options.host });
  act(() => {
    app.connection.emitEvent({
      type: 'conversation.list',
      conversations: [{ id: 'c1', title: 'My task', createdAt: AT, updatedAt: AT }],
    });
    app.connection.emitEvent({
      type: 'conversation.history',
      conversationId: 'c1',
      entries: options.entries ?? [],
      start: options.start ?? 0,
      state: 'idle',
    });
    app.connection.emitEvent({
      type: 'profiles',
      conversationId: 'c1',
      configured: options.configured ?? true,
      profiles: roleProfiles,
      customized: false,
    });
  });
  return app;
}
