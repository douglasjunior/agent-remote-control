import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { emitAvailability, emitLogin, emitStatus, sentOfType } from '../../test/auth-fixtures.js';
import type { FakeServerConnection } from '../../test/fake-server-connection.js';
import { remoteSettingViews } from '../../test/remote-settings.js';
import { renderApp } from '../../test/render-app.js';
import { hostedHost } from '../../test/test-host.js';


const NODE_AND_PNPM = { node: { ok: true, version: '24.23.0' }, pnpm: { ok: true, version: '10.4.1' } } as const;
const MISSING_ON_MAC = { git: { ok: false, hint: 'Git comes with the Xcode Command Line Tools.', code: 'requirement.gitWithXcode' }, ...NODE_AND_PNPM, installable: ['xcode-clt'] } as const;
const PRESENT = { git: { ok: true }, ...NODE_AND_PNPM, installable: [] } as const;

function openFirstRun() {
  return { ...renderApp('/', { firstRun: true }), user: userEvent.setup() };
}

const emitRequirements = (connection: FakeServerConnection, report: typeof MISSING_ON_MAC | typeof PRESENT) =>
  act(() => connection.emitEvent({ type: 'requirements', ...report }));

async function goToStep(user: ReturnType<typeof userEvent.setup>, title: string, from = 'Requirements') {
  const steps = ['Requirements', 'Agent', 'Phone', 'Start a conversation'];
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('heading', { name: from })).toBeInTheDocument();
  for (let index = steps.indexOf(from); index < steps.indexOf(title); index += 1) {
    await user.click(within(dialog).getByRole('button', { name: 'Next' }));
  }
  return within(await screen.findByRole('dialog'));
}

describe('FirstRun', () => {
  it('should open when no agent is signed in, and not for the first answer alone', async () => {
    const { connection } = openFirstRun();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    emitStatus(connection, ['claude', 'unauthenticated']);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 4')).toBeInTheDocument();
  });

  it('should open when no agent is installed at all', async () => {
    const { connection } = openFirstRun();

    emitStatus(connection);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('should stay closed when an agent is signed in', () => {
    const { connection } = openFirstRun();

    emitStatus(connection, ['claude', 'authenticated'], ['codex', 'unauthenticated']);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should stay closed once it was skipped or finished', () => {
    const { connection } = renderApp();

    emitStatus(connection, ['claude', 'unauthenticated']);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should remember a skip', async () => {
    const { connection, user } = openFirstRun();
    emitStatus(connection, ['claude', 'unauthenticated']);

    await user.click(await screen.findByRole('button', { name: 'Skip setup' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem('arc.firstRunDismissed')).toBe('true');
  });

  it('should leave the Phone step out on a page away from the computer that runs ARC, and say which computer it checks', async () => {
    const { connection } = renderApp('/', { firstRun: true, host: hostedHost() });
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);

    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('Step 1 of 3')).toBeInTheDocument();
    expect(dialog.getByText('What the projects need from the computer that runs ARC. ARC works without it: skip what you don\'t need.')).toBeInTheDocument();
    expect(dialog.getByRole('status')).toHaveTextContent('Checking the computer that runs ARC…');
    await user.click(dialog.getByRole('button', { name: 'Next' }));
    await user.click(dialog.getByRole('button', { name: 'Next' }));

    expect(dialog.getByRole('heading', { name: 'Start a conversation' })).toBeInTheDocument();
  });

  it('should stay open when the agent signs in during the wizard', async () => {
    const { connection, user } = openFirstRun();
    emitStatus(connection, ['claude', 'unauthenticated']);
    await goToStep(user, 'Agent');
    emitAvailability(connection, ['claude', true]);

    emitLogin(connection, 'claude', { kind: 'completed' });
    emitStatus(connection, ['claude', 'authenticated']);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Logged in')).toBeInTheDocument();
  });

  describe('requirements', () => {
    it('should ask for the check and say it is running until the answer', async () => {
      const { connection } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);

      expect(await screen.findByText('Checking this computer…')).toBeInTheDocument();
      expect(sentOfType(connection, 'requirements.get')).toEqual([{ type: 'requirements.get' }]);
    });

    it('should say git is fine, with no install offered', async () => {
      const { connection } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);
      await screen.findByRole('dialog');

      emitRequirements(connection, PRESENT);

      expect(screen.getByText('Installed. The agents use it to keep each task in its own folder.')).toBeInTheDocument();
      expect(screen.getByText('Node.js 24.23.0 is installed. The projects ARC creates run on it.')).toBeInTheDocument();
      expect(screen.getByText('pnpm 10.4.1 is installed. The projects ARC creates install their packages with it.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Command Line Tools/ })).not.toBeInTheDocument();
    });

    it('should tell an old Node.js and a missing pnpm what to do, with the server\'s translated hints', async () => {
      const { connection } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);
      await screen.findByRole('dialog');

      act(() => connection.emitEvent({
        type: 'requirements',
        git: { ok: true },
        node: {
          ok: false,
          version: '18.19.0',
          hint: 'Node.js is old.',
          code: 'requirement.nodeOutdated',
          params: { version: '18.19.0', minimum: 24, url: 'https://nodejs.org/en/download', manager: 'nvm-windows', managerUrl: 'https://github.com/coreybutler/nvm-windows' },
        },
        pnpm: { ok: false, hint: 'Install pnpm.', code: 'requirement.pnpmInstall', params: { url: 'https://pnpm.io/installation' } },
        installable: [],
      }));

      expect(screen.getByText('The projects ARC creates run on Node.js. Node.js 18.19.0 is older than 24: update it from https://nodejs.org/en/download or switch versions with nvm-windows (https://github.com/coreybutler/nvm-windows), then check again.')).toBeInTheDocument();
      expect(screen.getByText('The projects ARC creates install their packages with pnpm. Install pnpm with npm install -g pnpm (other ways at https://pnpm.io/installation), then check again.')).toBeInTheDocument();
    });

    it('should name what is missing and, on macOS, install it and check again', async () => {
      const { connection, user } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);
      await screen.findByRole('dialog');
      emitRequirements(connection, MISSING_ON_MAC);
      expect(screen.getByText(/Missing\..*Xcode Command Line Tools/)).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Install the Command Line Tools' }));
      expect(sentOfType(connection, 'requirements.install')).toEqual([{ type: 'requirements.install', name: 'xcode-clt' }]);
      expect(screen.getByRole('button', { name: 'Install the Command Line Tools' })).toBeDisabled();

      act(() => connection.emitEvent({ type: 'requirements.install', name: 'xcode-clt', state: 'started' }));
      expect(screen.getByRole('status')).toHaveTextContent('Finish the installer window');

      await user.click(screen.getByRole('button', { name: 'Check again' }));
      expect(sentOfType(connection, 'requirements.get')).toContainEqual({ type: 'requirements.get', refresh: true });
      emitRequirements(connection, PRESENT);
      expect(screen.getByText('Installed. The agents use it to keep each task in its own folder.')).toBeInTheDocument();
    });

    it('should show the hint translated from its code and parameters, and the English text without a known code', async () => {
      const { connection } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);
      await screen.findByRole('dialog');

      act(() => connection.emitEvent({
        type: 'requirements',
        git: { ok: false, hint: 'Install it.', code: 'requirement.gitForWindows', params: { url: 'https://git-scm.com/download/win' } },
        ...NODE_AND_PNPM,
        installable: [],
      }));
      expect(screen.getByText(/Install Git for Windows from https:\/\/git-scm\.com\/download\/win, then check again\./)).toBeInTheDocument();

      act(() => connection.emitEvent({ type: 'requirements', git: { ok: false, hint: 'Install it your way.' }, ...NODE_AND_PNPM, installable: [] }));
      expect(screen.getByText(/Install it your way\./)).toBeInTheDocument();
    });

    it('should say why an install failed, with a fallback when the server gave no reason', async () => {
      const { connection } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);
      await screen.findByRole('dialog');
      emitRequirements(connection, MISSING_ON_MAC);

      act(() => connection.emitEvent({ type: 'requirements.install', name: 'xcode-clt', state: 'failed', error: 'already installed' }));
      expect(screen.getByRole('alert')).toHaveTextContent('already installed');

      act(() => connection.emitEvent({ type: 'requirements.install', name: 'xcode-clt', state: 'failed' }));
      expect(screen.getByRole('alert')).toHaveTextContent('The install failed.');
    });

    it('should word a missing git without a hint', async () => {
      const { connection } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);
      await screen.findByRole('dialog');

      act(() => connection.emitEvent({ type: 'requirements', git: { ok: false }, ...NODE_AND_PNPM, installable: [] }));

      expect(screen.getByText('Missing. The agents use it to keep each task in its own folder.')).toBeInTheDocument();
    });
  });

  describe('agent', () => {
    it('should list the agents found, link to the instructions of the missing ones, check again and sign in', async () => {
      const { connection, user } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);

      const step = await goToStep(user, 'Agent');
      expect(sentOfType(connection, 'agents.availability')).toEqual([{ type: 'agents.availability' }]);
      emitAvailability(connection, ['claude', true], ['cursor', false]);

      expect(step.getByRole('link', { name: 'How to install Cursor' })).toHaveAttribute('href', 'https://example.com/install/cursor');
      await user.click(step.getByRole('button', { name: 'Check again' }));
      expect(sentOfType(connection, 'agents.availability')).toContainEqual({ type: 'agents.availability', refresh: true });
      await user.click(step.getByRole('button', { name: 'Authenticate Claude Code' }));
      expect(sentOfType(connection, 'auth.login')).toEqual([{ type: 'auth.login', agentId: 'claude' }]);
    });
  });

  describe('phone', () => {
    const LINK = 'https://arc.example.com/i/0123456789abcdef0123#fp=AAAA&token=secret';
    async function openPhone() {
      const app = openFirstRun();
      emitStatus(app.connection, ['claude', 'unauthenticated']);
      const step = await goToStep(app.user, 'Phone');
      act(() => app.connection.emitEvent({ type: 'remote.link', link: null }));
      act(() => app.connection.emitEvent({ type: 'settings', settings: remoteSettingViews(false, '') }));
      return { ...app, step };
    }
    const setRequests = (connection: FakeServerConnection) => sentOfType(connection, 'settings.set') as unknown as { requestId: string; changes: unknown }[];

    it('should offer ARC\'s public server and ask for an address of your own before turning on', async () => {
      const { connection, user, step } = await openPhone();
      expect(step.getByRole('radio', { name: /ARC's public server/ })).toBeChecked();

      await user.click(step.getByRole('radio', { name: 'My own server' }));
      await user.click(step.getByRole('switch', { name: 'Remote access' }));

      expect(step.getByRole('alert')).toHaveTextContent('Enter the address of your server.');
      expect(setRequests(connection)).toEqual([]);
    });

    it('should save when the switch is turned on, then show the QR code and let Next move on', async () => {
      const { connection, user, step } = await openPhone();
      await user.click(step.getByRole('radio', { name: 'My own server' }));
      await user.type(step.getByLabelText('Server address'), 'http://localhost:3999');
      await user.click(step.getByRole('switch', { name: 'Remote access' }));
      const [request] = setRequests(connection);
      expect(request!.changes).toEqual({ REMOTE_ENABLED: true, REMOTE_URL: 'http://localhost:3999' });

      act(() => connection.emitEvent({ type: 'settings.result', requestId: request!.requestId, ok: true }));
      act(() => connection.emitEvent({ type: 'settings', settings: remoteSettingViews(true, 'http://localhost:3999') }));
      act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));
      act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));
      expect(step.getByRole('switch', { name: 'Remote access' })).toBeChecked();
      await user.click(await step.findByRole('button', { name: 'Show QR code' }));
      expect(await screen.findByRole('img', { name: /QR/ })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Next' }));

      expect(screen.getByRole('heading', { name: 'Start a conversation' })).toBeInTheDocument();
      expect(setRequests(connection)).toHaveLength(1);
    });

    it('should move on with Next and Back without saving anything', async () => {
      const { connection, user } = await openPhone();

      await user.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByRole('heading', { name: 'Start a conversation' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Back' }));

      expect(screen.getByRole('heading', { name: 'Phone' })).toBeInTheDocument();
      expect(setRequests(connection)).toEqual([]);
    });
  });

  describe('start a conversation', () => {
    it('should go back a step and suggest first messages on the last one', async () => {
      const { connection, user } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);
      const last = await goToStep(user, 'Start a conversation');
      expect(last.getAllByRole('button', { name: /./ }).map(button => button.textContent)).toEqual(expect.arrayContaining([
        'Create a shopping list web app',
        'Create a landing page for my bakery',
        'What can you and your team do?',
      ]));

      await user.click(last.getByRole('button', { name: 'Back' }));

      expect(screen.getByRole('heading', { name: 'Phone' })).toBeInTheDocument();
    });

    it('should dismiss the wizard and write the chosen message in the focused home composer without sending it', async () => {
      const { connection, user } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);
      const last = await goToStep(user, 'Start a conversation');

      await user.click(last.getByRole('button', { name: 'Create a shopping list web app' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(localStorage.getItem('arc.firstRunDismissed')).toBe('true');
      const composer = screen.getByLabelText('Message');
      expect(composer).toHaveValue('Create a shopping list web app');
      expect(composer).toHaveFocus();
      expect(sentOfType(connection, 'message.send')).toEqual([]);

      await user.type(composer, ' with prices');

      expect(composer).toHaveValue('Create a shopping list web app with prices');
    });

    it('should finish with Done', async () => {
      const { connection, user } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);
      await goToStep(user, 'Start a conversation');

      await user.click(screen.getByRole('button', { name: 'Done' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(localStorage.getItem('arc.firstRunDismissed')).toBe('true');
    });
  });
});
