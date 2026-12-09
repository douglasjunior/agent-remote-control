import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';

import { HostProvider } from '../host/host-context.js';

import { browserHost } from './test-host.js';


/** What a composer rendered on its own needs around it: the app's router and the host of a browser page. */
export function ComposerProviders({ children }: { readonly children: ReactNode }) {
  return (
    <MemoryRouter>
      <HostProvider host={browserHost()}>{children}</HostProvider>
    </MemoryRouter>
  );
}
