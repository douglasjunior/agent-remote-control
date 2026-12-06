import type { SettingView } from '@agent-remote-control/protocol/settings';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';

import { RemoteAccessForm } from './remote-access-form.js';


const ARC = 'https://arc-p2p-server.arc.douglasjunior.work';

const enabledView = (value: boolean, envOnly = false): SettingView => ({ key: 'REMOTE_ENABLED', group: 'remote', apply: 'live', envOnly, source: 'default', kind: 'boolean', value, defaultValue: false });
const urlView = (value: string, envOnly = false): SettingView => ({ key: 'REMOTE_URL', group: 'remote', apply: 'live', envOnly, source: 'saved', kind: 'text', value, defaultValue: '' });

type Saved = { requestId: string; changes: Record<string, unknown> };

function renderForm(settings: readonly SettingView[] | null = [enabledView(false), urlView('')]) {
  const connection = new FakeServerConnection();
  const onSaved = rs.fn();
  render(
    <ConnectionProvider connection={connection}>
      <RemoteAccessForm id="form" onSaved={onSaved} />
    </ConnectionProvider>,
  );
  act(() => connection.emitStatus('open'));
  if (settings !== null) {
    act(() => connection.emitEvent({ type: 'settings', settings: [...settings] }));
  }
  const requests = () => connection.sent.filter(command => command.type === 'settings.set') as unknown as Saved[];
  const answer = (requestId: string, ok: boolean) =>
    act(() => connection.emitEvent(ok ? { type: 'settings.result', requestId, ok } : { type: 'settings.result', requestId, ok, error: 'Could not save' }));
  return { connection, onSaved, requests, answer, user: userEvent.setup() };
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

  it('should turn on with the public server, disable the controls while saving and report the save', async () => {
    const { requests, answer, onSaved, user } = renderForm();

    await user.click(remoteSwitch());

    expect(requests()).toHaveLength(1);
    expect(requests()[0]!.changes).toEqual({ REMOTE_ENABLED: true, REMOTE_URL: ARC });
    expect(remoteSwitch()).toHaveAttribute('aria-disabled', 'true');
    answer('someone-else', true);
    expect(onSaved).not.toHaveBeenCalled();
    answer(requests()[0]!.requestId, true);
    expect(onSaved).toHaveBeenCalledTimes(1);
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
});
