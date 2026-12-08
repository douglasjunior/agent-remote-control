import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { AppHost } from '../../host/app-host.js';
import { HostProvider } from '../../host/host-context.js';
import { fakeDesktopApi } from '../../test/fake-desktop-api.js';
import { browserHost, desktopHost } from '../../test/test-host.js';

import { DesktopUpdateNotice } from './desktop-update-notice.js';


function mount(host: AppHost) {
  return render(<HostProvider host={host}><DesktopUpdateNotice /></HostProvider>);
}

describe('DesktopUpdateNotice', () => {
  it('should render nothing in a browser', () => {
    const { container } = mount(browserHost());
    expect(container).toBeEmptyDOMElement();
  });

  it('should render nothing while the desktop app has no update ready', () => {
    const { container } = mount(desktopHost(fakeDesktopApi()));
    expect(container).toBeEmptyDOMElement();
  });

  it('should ask the app for the restart that installs the update when one is ready', async () => {
    const api = fakeDesktopApi();
    mount(desktopHost(api));

    act(() => api.changeUpdate({ kind: 'ready', version: '2.0.0', action: 'restart' }));
    await userEvent.setup().click(screen.getByRole('button', { name: /Restart to update \(2\.0\.0\)/ }));

    expect(api.installs).toBe(1);
  });

  it('should offer to move the app to Applications when it cannot replace itself', () => {
    mount(desktopHost(fakeDesktopApi({ update: { kind: 'ready', version: '2.0.0', action: 'move' } })));

    expect(screen.getByRole('button', { name: /Move to Applications to update/ })).toBeInTheDocument();
  });

  it('should send the person to the Microsoft Store when the Store installs the update', async () => {
    const api = fakeDesktopApi({ update: { kind: 'ready', version: '2.0.0', action: 'store' } });
    mount(desktopHost(api));

    await userEvent.setup().click(screen.getByRole('button', { name: /Update in the Microsoft Store \(2\.0\.0\)/ }));

    expect(api.installs).toBe(1);
  });
});
