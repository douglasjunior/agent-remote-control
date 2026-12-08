import type { SettingView } from '@agent-remote-control/protocol/settings';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ConnectionProvider } from '../../connection/connection-context.js';
import type { AppHost } from '../../host/app-host.js';
import { HostProvider } from '../../host/host-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';
import { browserHost, hostedHost } from '../../test/test-host.js';

import { RemoteAccessForm } from './remote-access-form.js';
import { SettingsViewsProvider } from './settings-views-provider.js';


const ARC = 'https://arc-p2p-server.arc.douglasjunior.work';

const enabledView = (value: boolean, envOnly = false): SettingView => ({ key: 'REMOTE_ENABLED', group: 'remote', apply: 'live', envOnly, source: 'default', kind: 'boolean', value, defaultValue: false });
const urlView = (value: string, envOnly = false): SettingView => ({ key: 'REMOTE_URL', group: 'remote', apply: 'live', envOnly, source: 'saved', kind: 'text', value, defaultValue: '' });

type Saved = { requestId: string; changes: Record<string, unknown> };

function renderForm(settings: readonly SettingView[] | null = [enabledView(false), urlView('')], host: AppHost = browserHost()) {
  const connection = new FakeServerConnection();
  render(
    <HostProvider host={host}>
      <ConnectionProvider connection={connection}>
        <SettingsViewsProvider>
          <RemoteAccessForm id="form" />
        </SettingsViewsProvider>
      </ConnectionProvider>
    </HostProvider>,
  );
  act(() => connection.emitStatus('open'));
  if (settings !== null) {
    act(() => connection.emitEvent({ type: 'settings', settings: [...settings] }));
  }
  const requests = () => connection.sent.filter(command => command.type === 'settings.set') as unknown as Saved[];
  const answer = (requestId: string, ok: boolean) =>
    act(() => connection.emitEvent(ok ? { type: 'settings.result', requestId, ok } : { type: 'settings.result', requestId, ok, error: 'Could not save' }));
  const publish = (...views: SettingView[]) => act(() => connection.emitEvent({ type: 'settings', settings: views }));
  return { connection, requests, answer, publish, user: userEvent.setup() };
}

const publicServer = () => screen.getByRole('radio', { name: /ARC's public server/ });
const ownServer = () => screen.getByRole('radio', { name: 'My own server' });
const remoteSwitch = () => screen.getByRole('switch', { name: 'Remote access' });

describe('RemoteAccessForm', () => {
  it('should select ARC\'s public server and hide the address field when nothing is saved', () => {
    renderForm();

    expect(publicServer()).toBeChecked();
    expect(screen.getByText('Recommended')).toBeInTheDocument();
    expect(ownServer()).not.toBeChecked();
    expect(screen.queryByLabelText('Server address')).not.toBeInTheDocument();
    expect(remoteSwitch()).not.toBeChecked();
    expect(screen.getByRole('link', { name: /Learn more/ })).toHaveAttribute('href', 'https://github.com/douglasjunior/agent-remote-control/blob/main/docs/WEB.md#remote-access');
  });

  it('should choose no server while on without an address, and save the one picked', async () => {
    const { requests, user } = renderForm([enabledView(true), urlView('')]);

    expect(publicServer()).not.toBeChecked();
    expect(ownServer()).not.toBeChecked();
    await user.click(publicServer());

    expect(requests()[0]!.changes).toEqual({ REMOTE_URL: ARC });
  });

  it('should select ARC\'s public server when it is the saved address', () => {
    renderForm([enabledView(true), urlView(ARC)]);

    expect(publicServer()).toBeChecked();
    expect(remoteSwitch()).toBeChecked();
  });

  it('should select the own server and show its address when another one is saved', () => {
    renderForm([enabledView(true), urlView('https://mine.example.com')]);

    expect(ownServer()).toBeChecked();
    expect(screen.getByLabelText('Server address')).toHaveValue('https://mine.example.com');
  });

  it('should keep everything locked until the server reports the settings', () => {
    renderForm(null);

    expect(remoteSwitch()).toHaveAttribute('aria-disabled', 'true');
    expect(publicServer()).toHaveAttribute('aria-disabled', 'true');
  });

  it('should lock the form when the environment sets the remote access', () => {
    renderForm([enabledView(false, true), urlView('')]);

    expect(remoteSwitch()).toHaveAttribute('aria-disabled', 'true');
  });

  it('should turn on with the public server and disable the controls until the save is answered', async () => {
    const { requests, answer, user } = renderForm();

    await user.click(remoteSwitch());

    expect(requests()).toHaveLength(1);
    expect(requests()[0]!.changes).toEqual({ REMOTE_ENABLED: true, REMOTE_URL: ARC });
    expect(remoteSwitch()).toHaveAttribute('aria-disabled', 'true');
    answer('someone-else', true);
    expect(remoteSwitch()).toHaveAttribute('aria-disabled', 'true');
    answer(requests()[0]!.requestId, true);
    expect(remoteSwitch()).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('should ask for an address before turning on with the own server', async () => {
    const { requests, user } = renderForm();
    await user.click(ownServer());

    await user.click(remoteSwitch());

    expect(screen.getByRole('alert')).toHaveTextContent('Enter the address of your server.');
    expect(requests()).toEqual([]);
    expect(remoteSwitch()).not.toBeChecked();
  });

  it('should refuse an address that is not HTTPS before turning on', async () => {
    const { requests, user } = renderForm();
    await user.click(ownServer());
    await user.type(screen.getByLabelText('Server address'), 'http://arc.example.com');

    await user.click(remoteSwitch());

    expect(screen.getByRole('alert')).toHaveTextContent('Use the HTTPS URL of a signaling server');
    expect(screen.getByLabelText('Server address')).toBeInvalid();
    expect(requests()).toEqual([]);
  });

  it('should turn on with the typed address, trimmed', async () => {
    const { requests, user } = renderForm();
    await user.click(ownServer());
    await user.type(screen.getByLabelText('Server address'), ' https://arc.example.com ');

    await user.click(remoteSwitch());

    expect(requests()[0]!.changes).toEqual({ REMOTE_ENABLED: true, REMOTE_URL: 'https://arc.example.com' });
  });

  it('should show the refusal of the server and keep the typed address', async () => {
    const { requests, answer, user } = renderForm();
    await user.click(ownServer());
    await user.type(screen.getByLabelText('Server address'), 'https://arc.example.com');
    await user.click(remoteSwitch());

    answer(requests()[0]!.requestId, false);

    expect(screen.getByRole('alert')).toHaveTextContent('Could not save');
    expect(screen.getByLabelText('Server address')).toHaveValue('https://arc.example.com');
    expect(remoteSwitch()).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('should drop the refusal of the server once the address changes', async () => {
    const { requests, answer, user } = renderForm();
    await user.click(ownServer());
    await user.type(screen.getByLabelText('Server address'), 'https://arc.example.com');
    await user.click(remoteSwitch());
    answer(requests()[0]!.requestId, false);

    await user.type(screen.getByLabelText('Server address'), '/');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should drop the refusal of the server once another server is picked', async () => {
    const { requests, answer, user } = renderForm();
    await user.click(remoteSwitch());
    answer(requests()[0]!.requestId, false);

    await user.click(ownServer());

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should turn off without touching the address', async () => {
    const { requests, user } = renderForm([enabledView(true), urlView(ARC)]);

    await user.click(remoteSwitch());

    expect(requests()[0]!.changes).toEqual({ REMOTE_ENABLED: false });
  });

  it('should save the public server at once when picked while on', async () => {
    const { requests, user } = renderForm([enabledView(true), urlView('https://mine.example.com')]);

    await user.click(publicServer());

    expect(requests()[0]!.changes).toEqual({ REMOTE_URL: ARC });
  });

  it('should not save anything when a server is picked while off', async () => {
    const { requests, user } = renderForm();

    await user.click(ownServer());
    await user.click(publicServer());

    expect(requests()).toEqual([]);
  });

  it('should save a typed address when the field loses focus while on', async () => {
    const { requests, user } = renderForm([enabledView(true), urlView(ARC)]);
    await user.click(ownServer());
    await user.type(screen.getByLabelText('Server address'), 'https://mine.example.com');
    expect(requests()).toEqual([]);

    await user.tab();

    expect(requests()[0]!.changes).toEqual({ REMOTE_URL: 'https://mine.example.com' });
  });

  it('should save a typed address on Enter while on, and not again on blur', async () => {
    const { requests, answer, user } = renderForm([enabledView(true), urlView(ARC)]);
    await user.click(ownServer());
    await user.type(screen.getByLabelText('Server address'), 'https://mine.example.com{Enter}');

    expect(requests()).toHaveLength(1);
    answer(requests()[0]!.requestId, true);
  });

  it('should not save an address that is already saved', async () => {
    const { requests, user } = renderForm([enabledView(true), urlView('https://mine.example.com')]);

    await user.click(screen.getByLabelText('Server address'));
    await user.tab();

    expect(requests()).toEqual([]);
  });

  it('should show the error of an invalid address on blur while on, without saving', async () => {
    const { requests, user } = renderForm([enabledView(true), urlView('https://mine.example.com')]);
    await user.clear(screen.getByLabelText('Server address'));

    await user.tab();

    expect(screen.getByRole('alert')).toHaveTextContent('Enter the address of your server.');
    expect(requests()).toEqual([]);
  });

  it('should not save a typed address while off', async () => {
    const { requests, user } = renderForm();
    await user.click(ownServer());
    await user.type(screen.getByLabelText('Server address'), 'https://mine.example.com{Enter}');
    await user.tab();

    expect(requests()).toEqual([]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should ignore the address field losing focus while a save is pending', async () => {
    const { requests, user } = renderForm([enabledView(true), urlView('https://mine.example.com')]);
    await user.type(screen.getByLabelText('Server address'), '{End}.br{Enter}');
    expect(requests()).toHaveLength(1);

    await user.tab();

    expect(requests()).toHaveLength(1);
  });

  it('should ask the server for the settings once, whatever the number of fields reading them', () => {
    const { connection } = renderForm();

    expect(connection.sent.filter(command => command.type === 'settings.get')).toHaveLength(1);
  });

  it('should show the saved choice again once the save succeeds', async () => {
    const { requests, answer, publish, user } = renderForm([enabledView(true), urlView('https://mine.example.com')]);
    await user.click(publicServer());
    expect(requests()[0]!.changes).toEqual({ REMOTE_URL: ARC });

    answer(requests()[0]!.requestId, true);
    publish(enabledView(true), urlView(ARC));

    expect(publicServer()).toBeChecked();
    publish(enabledView(true), urlView('https://other.example.com'));
    expect(ownServer()).toBeChecked();
    expect(screen.getByLabelText('Server address')).toHaveValue('https://other.example.com');
  });

  it('should show the address of a new saved value after an own address was saved', async () => {
    const { requests, answer, publish, user } = renderForm([enabledView(true), urlView(ARC)]);
    await user.click(ownServer());
    await user.type(screen.getByLabelText('Server address'), 'https://mine.example.com{Enter}');
    answer(requests()[0]!.requestId, true);
    publish(enabledView(true), urlView('https://mine.example.com'));
    expect(screen.queryByText(/Not saved yet/)).not.toBeInTheDocument();

    publish(enabledView(true), urlView('https://changed.example.com'));

    expect(screen.getByLabelText('Server address')).toHaveValue('https://changed.example.com');
  });

  it('should mark an address that is not saved yet while on, and not once it is saved', async () => {
    const { requests, answer, user } = renderForm([enabledView(true), urlView(ARC)]);
    await user.click(ownServer());
    expect(screen.getByText(/Not saved yet/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Server address'), 'https://mine.example.com');
    expect(screen.getByLabelText('Server address')).toHaveAccessibleDescription(/Not saved yet/);

    await user.tab();
    answer(requests()[0]!.requestId, true);

    expect(screen.queryByText(/Not saved yet/)).not.toBeInTheDocument();
  });

  it('should not mark the address while off, since nothing is applied until it is turned on', async () => {
    const { user } = renderForm();

    await user.click(ownServer());

    expect(screen.queryByText(/Not saved yet/)).not.toBeInTheDocument();
  });

  it('should lock the form and say why on a page that reaches the server over remote access', () => {
    renderForm([enabledView(true), urlView(ARC)], hostedHost());

    expect(remoteSwitch()).toHaveAttribute('aria-disabled', 'true');
    expect(publicServer()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(/You reach this computer through remote access/)).toBeInTheDocument();
  });

  it('should say the environment sets remote access when it does', () => {
    renderForm([enabledView(false, true), urlView('', true)]);

    expect(screen.getByText(/set by the environment variables REMOTE_ENABLED and REMOTE_URL/)).toBeInTheDocument();
  });

  it('should show a failure of the connection while saving', async () => {
    const { connection, requests, user } = renderForm();
    await user.click(remoteSwitch());
    expect(requests()).toHaveLength(1);

    act(() => connection.emitStatus('closed'));

    expect(screen.getByRole('alert')).toHaveTextContent('The connection closed before the server confirmed the change');
  });
});
