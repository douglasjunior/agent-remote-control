import { act, render, screen } from '@testing-library/react';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';
import { remoteSettingViews } from '../../test/remote-settings.js';

import { SettingsViewsProvider, useSettingView, useSettingViews } from './settings-views-provider.js';


function Probe() {
  const { views, restart } = useSettingViews();
  const url = useSettingView('REMOTE_URL');
  return <p>{views === null ? 'loading' : `${views.length} settings, ${url?.kind === 'text' ? url.value : 'no url'}, ${restart.pending.length} pending`}</p>;
}

describe('SettingsViewsProvider', () => {
  it('should ask once the connection opens, for every reader at once, and follow the settings the server sends', () => {
    const connection = new FakeServerConnection();
    render(
      <ConnectionProvider connection={connection}>
        <SettingsViewsProvider>
          <Probe />
          <Probe />
        </SettingsViewsProvider>
      </ConnectionProvider>,
    );
    expect(screen.getAllByText('loading')).toHaveLength(2);

    act(() => connection.emitStatus('open'));
    act(() => connection.emitEvent({ type: 'settings', settings: remoteSettingViews(true, 'https://arc.example.com'), restart: { pending: ['WEB_PORT'], available: true } }));

    expect(screen.getAllByText('2 settings, https://arc.example.com, 1 pending')).toHaveLength(2);
    act(() => connection.emitEvent({ type: 'settings', settings: [] }));
    expect(screen.getAllByText('0 settings, no url, 0 pending')).toHaveLength(2);
    expect(connection.sent).toEqual([{ type: 'settings.get' }]);
  });

  it('should refuse to be read outside its provider', () => {
    expect(() => render(<Probe />)).toThrow('useSettingViews must be used inside SettingsViewsProvider');
  });
});
