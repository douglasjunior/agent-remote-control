import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { emitAvailability, emitLogin, emitStatus, sentOfType } from '../../test/auth-fixtures.js';
import type { FakeServerConnection } from '../../test/fake-server-connection.js';
import { renderApp } from '../../test/render-app.js';


const MISSING_ON_MAC = { git: { ok: false, hint: 'Git comes with the Xcode Command Line Tools.' }, installable: ['xcode-clt'] } as const;
const PRESENT = { git: { ok: true }, installable: [] } as const;

function openFirstRun() {
  return { ...renderApp('/', { firstRun: true }), user: userEvent.setup() };
}

const emitRequirements = (connection: FakeServerConnection, report: typeof MISSING_ON_MAC | typeof PRESENT) =>
  act(() => connection.emitEvent({ type: 'requirements', ...report }));

async function goToStep(user: ReturnType<typeof userEvent.setup>, title: string, from = 'Requirements') {
  const steps = ['Requirements', 'Agent', 'Phone', 'First project'];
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

      expect(screen.getByText(/^Installed\./)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Command Line Tools/ })).not.toBeInTheDocument();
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
      expect(screen.getByText(/^Installed\./)).toBeInTheDocument();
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

      act(() => connection.emitEvent({ type: 'requirements', git: { ok: false }, installable: [] }));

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
    async function openPhone() {
      const app = openFirstRun();
      emitStatus(app.connection, ['claude', 'unauthenticated']);
      const step = await goToStep(app.user, 'Phone');
      return { ...app, step };
    }

    it('should ask for a valid address before turning remote access on', async () => {
      const { connection, user, step } = await openPhone();
      act(() => connection.emitEvent({ type: 'remote.link', link: null }));

      await user.click(step.getByRole('button', { name: 'Turn on remote access' }));
      expect(step.getByRole('alert')).toHaveTextContent('Enter the address of a signaling server.');

      await user.type(step.getByLabelText('Signaling server'), 'http://arc.example.com');
      await user.click(step.getByRole('button', { name: 'Turn on remote access' }));
      expect(step.getByRole('alert')).toHaveTextContent('Use the HTTPS URL of a signaling server');
      expect(sentOfType(connection, 'settings.set')).toEqual([]);
    });

    it('should save the setting, report a refusal, and show the QR code once the link exists', async () => {
      const { connection, user, step } = await openPhone();
      act(() => connection.emitEvent({ type: 'remote.link', link: null }));
      await user.type(step.getByLabelText('Signaling server'), ' https://arc.example.com ');

      await user.click(step.getByRole('button', { name: 'Turn on remote access' }));
      const [request] = sentOfType(connection, 'settings.set') as unknown as { requestId: string; changes: unknown }[];
      expect(request!.changes).toEqual({ REMOTE_ENABLED: true, REMOTE_URL: 'https://arc.example.com' });
      expect(step.getByLabelText('Signaling server')).toBeDisabled();

      act(() => connection.emitEvent({ type: 'settings.result', requestId: request!.requestId, ok: false, error: 'Could not save' }));
      expect(step.getByRole('alert')).toHaveTextContent('Could not save');
      expect(step.getByLabelText('Signaling server')).toBeEnabled();

      await user.click(step.getByRole('button', { name: 'Turn on remote access' }));
      const requests = sentOfType(connection, 'settings.set') as unknown as { requestId: string }[];
      act(() => connection.emitEvent({ type: 'settings.result', requestId: 'someone-else', ok: true }));
      expect(step.getByLabelText('Signaling server')).toBeDisabled();
      act(() => connection.emitEvent({ type: 'settings.result', requestId: requests[1]!.requestId, ok: true }));
      expect(sentOfType(connection, 'remote.link.get').length).toBeGreaterThan(1);

      const answer = () => act(() => connection.emitEvent({ type: 'remote.link', link: 'https://arc.example.com/i/0123456789abcdef0123#fp=AAAA&token=secret' }));
      answer();
      answer();
      await user.click(step.getByRole('button', { name: 'Show QR code' }));
      expect(await screen.findByRole('img', { name: /QR/ })).toBeInTheDocument();
    });
  });

  describe('phone address and Next', () => {
    const ARC = 'https://arc-p2p-server.arc.douglasjunior.work';
    async function openPhoneStep() {
      const app = openFirstRun();
      emitStatus(app.connection, ['claude', 'unauthenticated']);
      const step = await goToStep(app.user, 'Phone');
      act(() => app.connection.emitEvent({ type: 'remote.link', link: null }));
      return { ...app, step };
    }
    const setRequests = (connection: FakeServerConnection) => sentOfType(connection, 'settings.set') as unknown as { requestId: string; changes: unknown }[];

    it('should suggest the project server without saving it', async () => {
      const { connection, user, step } = await openPhoneStep();

      await user.click(step.getByRole('button', { name: 'Use ARC\'s server' }));

      expect(step.getByLabelText('Signaling server')).toHaveValue(ARC);
      expect(setRequests(connection)).toEqual([]);
    });

    it('should show the address the server uses and not suggest over it', async () => {
      const { connection, step } = await openPhoneStep();

      act(() => connection.emitEvent({ type: 'settings', settings: [{ key: 'REMOTE_URL', group: 'remote', apply: 'live', envOnly: false, source: 'env', kind: 'text', value: 'https://mine.example.com', defaultValue: '' }] }));

      expect(step.getByLabelText('Signaling server')).toHaveValue('https://mine.example.com');
      expect(step.queryByRole('button', { name: 'Use ARC\'s server' })).not.toBeInTheDocument();
    });

    it('should save a typed address when Next is pressed, then show the QR code and move on with the next press', async () => {
      const { connection, user, step } = await openPhoneStep();
      await user.type(step.getByLabelText('Signaling server'), 'https://arc.example.com');

      await user.click(step.getByRole('button', { name: 'Next' }));

      const [request] = setRequests(connection);
      expect(request!.changes).toEqual({ REMOTE_ENABLED: true, REMOTE_URL: 'https://arc.example.com' });
      expect(screen.getByRole('heading', { name: 'Phone' })).toBeInTheDocument();
      act(() => connection.emitEvent({ type: 'settings.result', requestId: request!.requestId, ok: true }));
      act(() => connection.emitEvent({ type: 'remote.link', link: 'https://arc.example.com/i/0123456789abcdef0123#fp=AAAA&token=secret' }));
      act(() => connection.emitEvent({ type: 'remote.link', link: 'https://arc.example.com/i/0123456789abcdef0123#fp=AAAA&token=secret' }));
      expect(await screen.findByRole('button', { name: 'Show QR code' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Phone' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Next' }));

      expect(screen.getByRole('heading', { name: 'First project' })).toBeInTheDocument();
      expect(setRequests(connection)).toHaveLength(1);
    });

    it('should disable Next and Back while the address is being saved', async () => {
      const { connection, user, step } = await openPhoneStep();
      await user.type(step.getByLabelText('Signaling server'), 'https://arc.example.com');

      await user.click(step.getByRole('button', { name: 'Next' }));

      expect(step.getByRole('button', { name: 'Next' })).toBeDisabled();
      expect(step.getByRole('button', { name: 'Back' })).toBeDisabled();
      expect(setRequests(connection)).toHaveLength(1);
      act(() => connection.emitEvent({ type: 'settings.result', requestId: setRequests(connection)[0]!.requestId, ok: false, error: 'Could not save' }));
      expect(step.getByRole('button', { name: 'Next' })).toBeEnabled();
      expect(step.getByRole('button', { name: 'Back' })).toBeEnabled();
    });

    it('should subscribe to the connection once however often the step renders', async () => {
      const app = openFirstRun();
      emitStatus(app.connection, ['claude', 'unauthenticated']);
      const step = await goToStep(app.user, 'Phone');
      act(() => app.connection.emitEvent({ type: 'remote.link', link: null }));
      const subscribe = rs.spyOn(app.connection, 'onEvent');

      await app.user.type(step.getByLabelText('Signaling server'), 'https://arc.example.com');

      expect(subscribe).not.toHaveBeenCalled();
    });

    it('should stay on the step with the address and the error when Next cannot save it', async () => {
      const { connection, user, step } = await openPhoneStep();
      await user.type(step.getByLabelText('Signaling server'), 'http://arc.example.com');

      await user.click(step.getByRole('button', { name: 'Next' }));
      expect(step.getByRole('alert')).toHaveTextContent('Use the HTTPS URL of a signaling server');
      expect(setRequests(connection)).toEqual([]);

      await user.clear(step.getByLabelText('Signaling server'));
      await user.type(step.getByLabelText('Signaling server'), 'https://arc.example.com');
      await user.click(step.getByRole('button', { name: 'Next' }));
      act(() => connection.emitEvent({ type: 'settings.result', requestId: setRequests(connection)[0]!.requestId, ok: false, error: 'Could not save' }));

      expect(step.getByRole('alert')).toHaveTextContent('Could not save');
      expect(step.getByLabelText('Signaling server')).toHaveValue('https://arc.example.com');
      expect(screen.getByRole('heading', { name: 'Phone' })).toBeInTheDocument();
    });

    it('should keep the typed address when going back and forth, and move on at once without one', async () => {
      const { user, step } = await openPhoneStep();
      await user.type(step.getByLabelText('Signaling server'), 'https://arc.example.com');
      await user.click(step.getByRole('button', { name: 'Back' }));
      await user.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByLabelText('Signaling server')).toHaveValue('https://arc.example.com');

      await user.clear(screen.getByLabelText('Signaling server'));
      await user.click(screen.getByRole('button', { name: 'Next' }));

      expect(screen.getByRole('heading', { name: 'First project' })).toBeInTheDocument();
    });
  });

  describe('first project', () => {
    it('should go back a step, and open the New project dialog from the last one', async () => {
      const { connection, user } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);
      const last = await goToStep(user, 'First project');
      await user.click(last.getByRole('button', { name: 'Back' }));
      expect(screen.getByRole('heading', { name: 'Phone' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Next' }));

      await user.click(screen.getByRole('button', { name: 'Create a project' }));

      expect(await screen.findByRole('heading', { name: 'New project' })).toBeInTheDocument();
      expect(screen.queryByText('Step 4 of 4')).not.toBeInTheDocument();
      expect(localStorage.getItem('arc.firstRunDismissed')).toBe('true');
    });

    it('should finish with Done', async () => {
      const { connection, user } = openFirstRun();
      emitStatus(connection, ['claude', 'unauthenticated']);
      await goToStep(user, 'First project');

      await user.click(screen.getByRole('button', { name: 'Done' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(localStorage.getItem('arc.firstRunDismissed')).toBe('true');
    });
  });
});
