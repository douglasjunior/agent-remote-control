import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { fakeDesktopApi } from '../../test/fake-desktop-api.js';

import { DesktopUpdateNotice } from './desktop-update-notice.js';


describe('DesktopUpdateNotice', () => {
  afterEach(() => {
    delete window.arcDesktop;
  });

  it('should render nothing in a browser', () => {
    const { container } = render(<DesktopUpdateNotice />);
    expect(container).toBeEmptyDOMElement();
  });

  it('should render nothing while the desktop app has no update ready', () => {
    window.arcDesktop = fakeDesktopApi();
    const { container } = render(<DesktopUpdateNotice />);
    expect(container).toBeEmptyDOMElement();
  });

  it('should offer the restart that installs the update when one is ready', async () => {
    const api = fakeDesktopApi();
    window.arcDesktop = api;
    render(<DesktopUpdateNotice />);

    act(() => api.changeUpdate({ kind: 'ready', version: '2.0.0', action: 'restart' }));
    await userEvent.setup().click(screen.getByRole('button', { name: /Restart to update \(2\.0\.0\)/ }));

    expect(api.restarted).toBe(1);
  });

  it('should offer to move the app to Applications when it cannot replace itself', () => {
    window.arcDesktop = fakeDesktopApi({ update: { kind: 'ready', version: '2.0.0', action: 'move' } });
    render(<DesktopUpdateNotice />);

    expect(screen.getByRole('button', { name: /Move to Applications to update/ })).toBeInTheDocument();
  });
});
