import type { LanAccess } from '@agent-remote-control/protocol/lan-access';
import type { SettingView } from '@agent-remote-control/protocol/settings';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { AppHost } from '../../host/app-host.js';
import { initializeI18n } from '../../i18n/i18n.js';
import { stubClipboard } from '../../test/clipboard.js';
import { fakeDesktopApi } from '../../test/fake-desktop-api.js';
import { renderApp } from '../../test/render-app.js';
import { browserHost, desktopHost, hostedHost } from '../../test/test-host.js';
import { stubWideHub } from '../../test/wide-hub.js';


const WIFI_LINK = 'http://192.168.1.20:3000/#token=secret';
const CABLE_LINK = 'http://10.0.0.5:3000/#token=secret';
const QR_LABEL = 'QR code with the link to this server';

const LISTEN_ON: SettingView = {
  key: 'HOST', group: 'network', apply: 'restart', envOnly: false, source: 'saved', kind: 'choice', value: '0.0.0.0', defaultValue: '0.0.0.0', options: ['0.0.0.0', '127.0.0.1'],
};
const PORT: SettingView = { key: 'PORT', group: 'network', apply: 'restart', envOnly: false, source: 'default', kind: 'integer', value: 3000, defaultValue: 3000 };

stubWideHub();

function openNetwork({ host = browserHost(), pending = false }: { host?: AppHost; pending?: boolean } = {}) {
  const app = renderApp('/settings/network', { host });
  act(() => app.connection.emitEvent({ type: 'settings', settings: [PORT, LISTEN_ON], restart: { pending: pending ? ['HOST'] : [], available: true } }));
  return app;
}

const answer = (connection: ReturnType<typeof renderApp>['connection'], access: LanAccess) =>
  act(() => connection.emitEvent({ type: 'lan.access', access }));
const lanRows = () => screen.queryAllByRole('listitem', { name: /:3000$/ });
const asked = (connection: ReturnType<typeof renderApp>['connection']) =>
  connection.sent.filter(command => command.type === 'lan.access.get');

describe('LanAccessPanel', () => {
  it('should ask for the links once connected and show nothing until the server answers', () => {
    const { connection } = openNetwork();

    expect(asked(connection)).toHaveLength(1);
    expect(lanRows()).toHaveLength(0);
  });

  it('should list the link of each network right below the listen address, named by its address and port', () => {
    const { connection } = openNetwork();
    answer(connection, { state: 'network', links: [WIFI_LINK, CABLE_LINK] });

    const listenOn = screen.getByRole('group', { name: 'Listen on' });
    const panel = listenOn.nextElementSibling as HTMLElement;
    expect(within(panel).getByText(/open ARC with one of these links, one for each network it is on/)).toBeInTheDocument();
    expect(within(panel).getByText(/carry the access token, so keep them private/)).toBeInTheDocument();
    expect(within(panel).getAllByRole('listitem').map(item => item.getAttribute('aria-label'))).toEqual(['192.168.1.20:3000', '10.0.0.5:3000']);
    expect(screen.queryByText(/secret/)).not.toBeInTheDocument();
  });

  it('should word the hint for a single link', () => {
    const { connection } = openNetwork();
    answer(connection, { state: 'network', links: [WIFI_LINK] });

    expect(screen.getByText(/open ARC with this link, already signed in\. It carries the access token, so keep it private/)).toBeInTheDocument();
  });

  it('should keep each QR code hidden until asked, then draw that link in the page', async () => {
    const user = userEvent.setup();
    const { connection } = openNetwork();
    answer(connection, { state: 'network', links: [WIFI_LINK, CABLE_LINK] });
    const cable = screen.getByRole('listitem', { name: '10.0.0.5:3000' });

    expect(screen.queryByRole('img', { name: QR_LABEL })).not.toBeInTheDocument();
    await user.click(within(cable).getByRole('button', { name: 'Show QR code' }));

    expect(within(cable).getByRole('img', { name: QR_LABEL }).querySelector('path')).not.toBeNull();
    expect(screen.getAllByRole('img', { name: QR_LABEL })).toHaveLength(1);
    await user.click(within(cable).getByRole('button', { name: 'Hide QR code' }));
    expect(screen.queryByRole('img', { name: QR_LABEL })).not.toBeInTheDocument();
  });

  it('should copy the whole link, token included', async () => {
    const user = userEvent.setup();
    const writeText = rs.fn(async () => undefined);
    stubClipboard({ secure: true, writeText });
    const { connection } = openNetwork();
    answer(connection, { state: 'network', links: [WIFI_LINK, CABLE_LINK] });

    await user.click(within(screen.getByRole('listitem', { name: '192.168.1.20:3000' })).getByRole('button', { name: 'Copy link' }));

    expect(writeText).toHaveBeenCalledWith(WIFI_LINK);
  });

  it('should explain that no other device reaches a computer without a network address', () => {
    const { connection } = openNetwork();
    answer(connection, { state: 'network', links: [] });

    expect(screen.getByText(/this computer has no network address right now/)).toBeInTheDocument();
    expect(lanRows()).toHaveLength(0);
  });

  it('should say that a saved listen address on loopback closes the links after the restart', () => {
    const { connection } = openNetwork({ pending: true });
    answer(connection, { state: 'network', links: [WIFI_LINK] });

    expect(screen.getByRole('listitem', { name: '192.168.1.20:3000' })).toBeInTheDocument();
    expect(screen.getByText('After the restart, the server listens on this computer only and no other device can reach it.')).toBeInTheDocument();
  });

  it('should show nothing while the server listens on loopback only, and say that a saved change opens it after the restart', () => {
    const { connection } = openNetwork();
    answer(connection, { state: 'loopback' });
    expect(screen.queryByText(/After the restart/)).not.toBeInTheDocument();
    expect(lanRows()).toHaveLength(0);

    act(() => connection.emitEvent({ type: 'settings', settings: [PORT, LISTEN_ON], restart: { pending: ['HOST'], available: true } }));

    expect(screen.getByText('After the restart, devices on the same network can open ARC, and the link they open shows here.')).toBeInTheDocument();
  });

  it('should show nothing when the server withholds the links', () => {
    const { connection } = openNetwork();
    answer(connection, { state: 'withheld' });

    expect(lanRows()).toHaveLength(0);
    expect(screen.queryByText(/After the restart/)).not.toBeInTheDocument();
  });

  it.each([['the hosted app', hostedHost()], ['a browser on another device', browserHost({ onServerMachine: false })]])('should never ask for the links from %s', (_name, host) => {
    const { connection } = openNetwork({ host });
    answer(connection, { state: 'network', links: [WIFI_LINK] });

    expect(asked(connection)).toHaveLength(0);
    expect(screen.queryByRole('listitem', { name: '192.168.1.20:3000' })).not.toBeInTheDocument();
  });

  it('should ask for the links in the desktop app, whose window is on the server\'s machine', () => {
    const { connection } = openNetwork({ host: desktopHost(fakeDesktopApi()) });
    answer(connection, { state: 'network', links: [WIFI_LINK] });

    expect(asked(connection)).toHaveLength(1);
    expect(screen.getByRole('listitem', { name: '192.168.1.20:3000' })).toBeInTheDocument();
  });

  it('should ask again when the connection opens again', () => {
    const { connection } = openNetwork();

    act(() => connection.emitStatus('closed'));
    act(() => connection.emitStatus('open'));

    expect(asked(connection)).toHaveLength(2);
  });

  it('should speak the language of the interface', () => {
    initializeI18n('pt');
    const { connection } = openNetwork();
    answer(connection, { state: 'network', links: [WIFI_LINK] });

    expect(screen.getByText(/abrem o ARC com este link/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mostrar QR code' })).toBeInTheDocument();
  });
});
