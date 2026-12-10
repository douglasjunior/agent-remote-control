import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Toaster } from 'sonner';

import type { AppHost } from '../../host/app-host.js';
import { HostProvider } from '../../host/host-context.js';
import { fakeDesktopApi } from '../../test/fake-desktop-api.js';
import { browserHost, desktopHost } from '../../test/test-host.js';

import { DesktopUpdateToast } from './desktop-update-toast.js';


function mount(host: AppHost) {
  return render(
    <HostProvider host={host}>
      <Toaster />
      <DesktopUpdateToast />
    </HostProvider>,
  );
}

describe('DesktopUpdateToast', () => {
  it('should offer nothing in a browser, nor in the desktop app while no update is ready', () => {
    mount(browserHost());
    mount(desktopHost(fakeDesktopApi()));

    expect(screen.queryByText(/is ready/)).not.toBeInTheDocument();
  });

  it('should offer the restart that installs a ready update, and ask the app for it', async () => {
    const api = fakeDesktopApi();
    mount(desktopHost(api));

    act(() => api.changeUpdate({ kind: 'ready', version: '2.0.0', action: 'restart' }));
    expect(await screen.findByText('ARC 2.0.0 is ready')).toBeInTheDocument();
    expect(screen.getByText('Restart ARC to install it.')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Restart' }));

    expect(api.installs).toBe(1);
    expect(screen.getByText('ARC 2.0.0 is ready')).toBeInTheDocument();
  });

  it.each([
    ['move', 'Move ARC to Applications to install it.', 'Move to Applications'],
    ['store', 'The Microsoft Store installs it.', 'Open the Store'],
  ] as const)('should word the %s action', async (action, description, button) => {
    mount(desktopHost(fakeDesktopApi({ update: { kind: 'ready', version: '2.0.0', action } })));

    expect(await screen.findByText(description)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: button })).toBeInTheDocument();
  });

  it('should keep a closed offer away until a newer version, and take it away when the update is gone', async () => {
    const user = userEvent.setup();
    const api = fakeDesktopApi({ update: { kind: 'ready', version: '2.0.0', action: 'restart' } });
    mount(desktopHost(api));
    await screen.findByText('ARC 2.0.0 is ready');

    await user.click(screen.getByRole('button', { name: 'Close toast' }));
    await rs.waitFor(() => expect(screen.queryByText('ARC 2.0.0 is ready')).not.toBeInTheDocument());
    act(() => api.changeUpdate({ kind: 'ready', version: '2.0.0', action: 'restart' }));
    expect(screen.queryByText('ARC 2.0.0 is ready')).not.toBeInTheDocument();

    act(() => api.changeUpdate({ kind: 'ready', version: '2.1.0', action: 'restart' }));
    expect(await screen.findByText('ARC 2.1.0 is ready')).toBeInTheDocument();

    act(() => api.changeUpdate({ kind: 'none' }));
    await rs.waitFor(() => expect(screen.queryByText('ARC 2.1.0 is ready')).not.toBeInTheDocument());
  });
});
