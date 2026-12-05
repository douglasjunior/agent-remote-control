import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { fakeDesktopApi, type FakeDesktopApi } from '../../test/fake-desktop-api.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';

import { DesktopStartupGate } from './desktop-startup-gate.js';


function mount(api?: FakeDesktopApi) {
  if (api) {
    window.arcDesktop = api;
  }
  const connection = new FakeServerConnection();
  render(
    <ConnectionProvider connection={connection}>
      <DesktopStartupGate><button type="button">The app</button></DesktopStartupGate>
    </ConnectionProvider>,
  );
  return connection;
}

describe('DesktopStartupGate', () => {
  afterEach(() => {
    delete window.arcDesktop;
  });

  it('should show the app alone in a browser', () => {
    mount();

    expect(screen.getByRole('button', { name: 'The app' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('should cover the app with the screen of the startup state and report the answer', async () => {
    const api = fakeDesktopApi({ startup: { kind: 'missing-folder', folder: '/gone' } });
    mount(api);

    expect(screen.getByRole('heading', { name: 'Your projects folder is missing' })).toBeInTheDocument();
    expect(screen.getByText('The app').parentElement).toHaveAttribute('inert');
    await userEvent.click(screen.getByRole('button', { name: 'Quit' }));

    expect(api.actions).toEqual(['quit']);
  });

  it('should follow the startup state the main process sends', () => {
    const api = fakeDesktopApi({ startup: { kind: 'starting' } });
    mount(api);
    expect(screen.getByRole('status')).toHaveTextContent('Starting the server…');

    act(() => api.changeStartup({ kind: 'error', lines: ['boom'] }));

    expect(screen.getByRole('heading', { name: 'ARC could not start' })).toBeInTheDocument();
  });

  it('should say it is connecting until the first sign-in, then leave the app alone', () => {
    const api = fakeDesktopApi({ startup: { kind: 'ready' } });
    const connection = mount(api);
    expect(screen.getByRole('status')).toHaveTextContent('Connecting…');

    act(() => connection.emitStatus('open'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'The app' })).toBeEnabled();

    act(() => {
      connection.emitStatus('starting');
      api.changeStartup({ kind: 'starting', note: 'Restarting…' });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Restarting…');

    act(() => {
      api.changeStartup({ kind: 'ready' });
      connection.emitStatus('connecting');
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('should leave a refused sign-in to the app', () => {
    const connection = mount(fakeDesktopApi({ startup: { kind: 'ready' } }));

    act(() => connection.emitStatus('unauthorized'));

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
