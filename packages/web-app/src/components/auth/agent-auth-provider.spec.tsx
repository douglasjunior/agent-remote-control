import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { emitAvailability, emitInstalledStatus as emitStatus, emitLogin, sentOfType } from '../../test/auth-fixtures.js';
import type { FakeServerConnection } from '../../test/fake-server-connection.js';
import { renderApp } from '../../test/render-app.js';


/** Opens the code input of the Agents section from the toast; the settings it lists arrive empty and Claude Code is installed. */
async function enterCode(connection: FakeServerConnection, user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Enter code' }));
  act(() => connection.emitEvent({ type: 'settings', settings: [] }));
  emitAvailability(connection, ['claude', true]);
}

describe('AgentAuthProvider', () => {
  afterEach(() => {
    rs.useRealTimers();
    toast.dismiss();
  });

  it('should ask for the login state when the app connects', () => {
    const { connection } = renderApp();

    expect(sentOfType(connection, 'auth.status')).toEqual([{ type: 'auth.status' }]);
  });

  it('should mark the settings, with no toast, while an agent is not logged in', async () => {
    const { connection } = renderApp();

    emitStatus(connection, ['claude', 'unauthenticated'], ['codex', 'authenticated']);

    expect(await screen.findByRole('link', { name: 'Settings, agent login needed' })).toBeInTheDocument();
    expect(toast.getToasts()).toEqual([]);
  });

  it('should show no toast before the first answer', () => {
    const { connection } = renderApp();

    emitLogin(connection, 'claude', { kind: 'url', url: 'https://claude.com/oauth' });

    expect(toast.getToasts()).toEqual([]);
  });

  it('should leave a login to the Agents section while it is open, and follow it in a toast elsewhere', async () => {
    const { connection } = renderApp('/settings/agents');
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    act(() => connection.emitEvent({ type: 'settings', settings: [] }));
    emitAvailability(connection, ['claude', true]);

    await user.click(await screen.findByRole('button', { name: 'Authenticate Claude Code' }));
    emitLogin(connection, 'claude', { kind: 'url', url: 'https://claude.com/oauth', code: 'AB12-CD34' });

    expect(sentOfType(connection, 'auth.login')).toEqual([{ type: 'auth.login', agentId: 'claude' }]);
    expect(await screen.findByRole('link', { name: /Open login page/ })).toBeInTheDocument();
    expect(toast.getToasts()).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Close settings' }));

    const link = await screen.findByRole('link', { name: /Open login page/ });
    expect(link).toHaveAttribute('href', 'https://claude.com/oauth');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(await screen.findByText('AB12-CD34')).toBeInTheDocument();
  });

  it('should never render a link that is not https', async () => {
    const { connection } = renderApp();
    emitStatus(connection, ['claude', 'unauthenticated']);

    emitLogin(connection, 'claude', { kind: 'url', url: 'javascript:alert(1)' });

    await screen.findByText('Log in to Claude Code');
    expect(screen.queryAllByRole('link').map(link => link.getAttribute('href'))).toEqual(['/settings']);
  });

  it('should cancel a login from the toast', async () => {
    const { connection } = renderApp();
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'url', url: 'https://claude.com/oauth' });

    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(sentOfType(connection, 'auth.cancel')).toEqual([{ type: 'auth.cancel', agentId: 'claude' }]);
  });

  it('should open the Agents section from the toast to type a code the browser shows, and send it', async () => {
    const { connection, router } = renderApp();
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'url', url: 'https://claude.com/oauth' });
    emitLogin(connection, 'claude', { kind: 'prompt', hint: 'Paste code here >' });

    await enterCode(connection, user);
    expect(router.state.location.pathname).toBe('/settings/agents');
    const input = await screen.findByLabelText('Paste the code the browser shows');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await user.type(input, '  abc#def  ');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(sentOfType(connection, 'auth.input')).toEqual([{ type: 'auth.input', agentId: 'claude', text: 'abc#def' }]);
    expect(input).not.toBeInTheDocument();
  });

  it('should keep the login toast after its action opens the code input', async () => {
    const { connection } = renderApp();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'prompt', hint: 'Paste code here >' });

    const enterCode = await screen.findByRole('button', { name: 'Enter code' });
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(enterCode);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    // Sonner removes a toast 200 ms after an action click that does not prevent the default.
    act(() => {
      rs.advanceTimersByTime(400);
    });

    expect(screen.getByText('Log in to Claude Code')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enter code' })).toBeInTheDocument();
  });

  it('should tell the user the code is being checked in the Agents section, with no toast over it', async () => {
    const { connection } = renderApp();
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'url', url: 'https://claude.com/oauth' });
    emitLogin(connection, 'claude', { kind: 'prompt', hint: 'Paste code here >' });
    await enterCode(connection, user);
    await user.type(await screen.findByLabelText('Paste the code the browser shows'), 'abc#def');

    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Checking the code…');
    expect(screen.getAllByText('Checking the code…')).toHaveLength(1);
    expect(toast.getToasts()).toEqual([]);
    expect(screen.queryByLabelText('Paste the code the browser shows')).not.toBeInTheDocument();
    // The toast shown before the Agents section opened leaves with an animation; the card's link stays.
    await waitFor(() => expect(screen.getAllByRole('link', { name: /Open login page/ })).toHaveLength(1));
  });

  it('should ask for the code again when the login did not accept it', async () => {
    const { connection } = renderApp();
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'prompt', hint: 'Paste code here >' });
    await enterCode(connection, user);
    await user.type(await screen.findByLabelText('Paste the code the browser shows'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByRole('status');

    emitLogin(connection, 'claude', { kind: 'prompt', hint: 'Invalid code.' });

    expect(await screen.findByRole('alert')).toHaveTextContent('That code was not accepted. Paste it again.');
    expect(screen.getByLabelText('Paste the code the browser shows')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('should keep the link while the code is checked and when a late link arrives', async () => {
    const { connection } = renderApp();
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'url', url: 'https://claude.com/oauth' });
    emitLogin(connection, 'claude', { kind: 'prompt', hint: 'Paste code here >' });
    await enterCode(connection, user);
    await user.type(await screen.findByLabelText('Paste the code the browser shows'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByRole('status');

    emitLogin(connection, 'claude', { kind: 'url', url: 'https://claude.com/oauth2' });

    expect(await screen.findByRole('link', { name: /Open login page/ })).toHaveAttribute('href', 'https://claude.com/oauth2');
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('should cancel a login that waits for a pasted code from its toast', async () => {
    const { connection } = renderApp();
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'prompt', hint: 'Paste code here >' });

    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(sentOfType(connection, 'auth.cancel')).toEqual([{ type: 'auth.cancel', agentId: 'claude' }]);
  });

  it('should cancel, from its toast, a login that is checking its code once the user left the Agents section', async () => {
    const { connection } = renderApp();
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'url', url: 'https://claude.com/oauth' });
    emitLogin(connection, 'claude', { kind: 'prompt', hint: 'Paste code here >' });
    await enterCode(connection, user);
    await user.type(await screen.findByLabelText('Paste the code the browser shows'), 'abc#def');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await user.click(screen.getByRole('button', { name: 'Close settings' }));

    const checking = (await screen.findByText('Checking the code…')).closest<HTMLElement>('[data-sonner-toast]')!;
    await user.click(within(checking).getByRole('button', { name: 'Cancel' }));

    expect(sentOfType(connection, 'auth.cancel')).toEqual([{ type: 'auth.cancel', agentId: 'claude' }]);
  });

  it('should not send a blank code', async () => {
    const { connection } = renderApp();
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'prompt', hint: 'Paste code here >' });
    await enterCode(connection, user);
    const input = await screen.findByLabelText('Paste the code the browser shows');

    await user.type(input, '   {Enter}');

    expect(sentOfType(connection, 'auth.input')).toEqual([]);
  });

  it('should tell a failed login once with a way to try again, which starts a login of its own', async () => {
    const { connection } = renderApp();
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'url', url: 'https://claude.com/oauth' });
    const inProgress = (await screen.findByText('Log in to Claude Code')).closest('li')!;
    expect(within(inProgress).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();

    emitLogin(connection, 'claude', { kind: 'failed', reason: 'Invalid code.' });
    expect(await screen.findByText('Claude Code login failed')).toBeInTheDocument();
    expect(screen.getByText('Invalid code.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Log in to Claude Code')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(sentOfType(connection, 'auth.login')).toEqual([{ type: 'auth.login', agentId: 'claude' }]);
    expect(await screen.findByText('Starting the Claude Code login…')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Invalid code.')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('should let a failed login be closed, keeping the failure for the Agents section', async () => {
    const { connection } = renderApp();
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'failed', reason: 'Invalid code.' });
    const failed = (await screen.findByText('Claude Code login failed')).closest('li')!;

    await user.click(within(failed).getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(screen.queryByText('Claude Code login failed')).not.toBeInTheDocument());
    emitStatus(connection, ['claude', 'unauthenticated']);
    expect(toast.getToasts()).toEqual([]);
  });

  it('should show the end of a login only in the Agents section while it shows that login, the failure counting as seen', async () => {
    const { connection } = renderApp('/settings/agents');
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    act(() => connection.emitEvent({ type: 'settings', settings: [] }));
    emitAvailability(connection, ['claude', true]);
    await screen.findByRole('button', { name: 'Authenticate Claude Code' });

    emitLogin(connection, 'claude', { kind: 'failed', reason: 'Invalid code.' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid code.');
    expect(toast.getToasts()).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Close settings' }));
    expect(screen.queryByText('Claude Code login failed')).not.toBeInTheDocument();
    expect(toast.getToasts()).toEqual([]);
  });

  it('should count as seen each failure the Agents section shows, one replacing another too', async () => {
    const { connection } = renderApp('/settings/agents');
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    act(() => connection.emitEvent({ type: 'settings', settings: [] }));
    emitAvailability(connection, ['claude', true]);
    await screen.findByRole('button', { name: 'Authenticate Claude Code' });

    emitLogin(connection, 'claude', { kind: 'failed', reason: 'Invalid code.' });
    emitLogin(connection, 'claude', { kind: 'failed', reason: 'The login timed out.' });
    expect(await screen.findByRole('alert')).toHaveTextContent('The login timed out.');
    await user.click(screen.getByRole('button', { name: 'Close settings' }));

    expect(toast.getToasts()).toEqual([]);
  });

  it('should take away an unseen failure when the Agents section opens, and tell a later one again', async () => {
    const { connection } = renderApp();
    const user = userEvent.setup();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'failed', reason: 'Invalid code.' });
    await screen.findByText('Claude Code login failed');
    const firstToast = toast.getToasts()[0]!.id;

    await user.click(screen.getByRole('link', { name: 'Settings, agent login needed' }));
    await user.click(await screen.findByRole('link', { name: /^Agents/ }));
    act(() => connection.emitEvent({ type: 'settings', settings: [] }));
    emitAvailability(connection, ['claude', true]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid code.');
    await waitFor(() => expect(toast.getToasts()).toEqual([]));

    await user.click(screen.getByRole('button', { name: 'Close settings' }));
    expect(toast.getToasts()).toEqual([]);

    emitLogin(connection, 'claude', { kind: 'failed', reason: 'The login timed out.' });
    expect(await screen.findByText('The login timed out.')).toBeInTheDocument();
    // Sonner removes a dismissed toast by its id once it has faded out, so a later toast of the agent takes a new one.
    expect(toast.getToasts().map(shown => shown.id)).not.toContain(firstToast);
  });

  it('should thank no one in a toast for a login the Agents section shows', async () => {
    const { connection } = renderApp('/settings/agents');
    emitStatus(connection, ['claude', 'unauthenticated']);
    act(() => connection.emitEvent({ type: 'settings', settings: [] }));
    emitAvailability(connection, ['claude', true]);
    await screen.findByRole('button', { name: 'Authenticate Claude Code' });

    emitLogin(connection, 'claude', { kind: 'completed' });

    expect(sentOfType(connection, 'auth.status')).toContainEqual({ type: 'auth.status', refresh: true });
    expect(toast.getToasts()).toEqual([]);
  });

  it('should remove a failure once a later login completes, from this page or another', async () => {
    const { connection } = renderApp();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'failed', reason: 'Invalid code.' });
    await screen.findByText('Claude Code login failed');

    emitLogin(connection, 'claude', { kind: 'completed' });

    expect(await screen.findByText('Claude Code is logged in')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Claude Code login failed')).not.toBeInTheDocument());
  });

  it('should thank the user and refresh when a login completes, with nothing of the login left', async () => {
    const { connection } = renderApp();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'url', url: 'https://claude.com/oauth', code: 'AB12-CD34' });
    await screen.findByText('Log in to Claude Code');

    emitLogin(connection, 'claude', { kind: 'completed' });
    expect(await screen.findByText('Claude Code is logged in')).toBeInTheDocument();
    expect(sentOfType(connection, 'auth.status')).toContainEqual({ type: 'auth.status', refresh: true });

    await waitFor(() => expect(screen.queryByText('Log in to Claude Code')).not.toBeInTheDocument());
    expect(screen.queryByRole('link', { name: /Open login page/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  it('should thank with the agent id when the name was never listed', async () => {
    const { connection } = renderApp();

    emitLogin(connection, 'mystery', { kind: 'completed' });

    expect(await screen.findByText('mystery is logged in')).toBeInTheDocument();
  });

  it('should remove the toast of an agent that has disappeared', async () => {
    const { connection } = renderApp();
    emitStatus(connection, ['claude', 'unauthenticated'], ['codex', 'unauthenticated']);
    emitLogin(connection, 'codex', { kind: 'url', url: 'https://openai.com/login' });
    await screen.findByText('Log in to OpenAI Codex');

    emitStatus(connection, ['claude', 'unauthenticated']);

    await waitFor(() => expect(screen.queryByText('Log in to OpenAI Codex')).not.toBeInTheDocument());
  });

  it('should ignore a failed check', async () => {
    const { connection } = renderApp();
    emitStatus(connection, ['claude', 'unauthenticated']);
    emitLogin(connection, 'claude', { kind: 'url', url: 'https://claude.com/oauth' });
    await screen.findByText('Log in to Claude Code');

    act(() => connection.emitEvent({ type: 'auth.status.failed' }));

    expect(screen.getByText('Log in to Claude Code')).toBeInTheDocument();
  });
});
