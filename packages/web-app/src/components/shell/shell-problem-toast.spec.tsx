import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Toaster } from 'sonner';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';

import { ShellProblemToast } from './shell-problem-toast.js';


function mount() {
  const connection = new FakeServerConnection();
  const view = render(
    <ConnectionProvider connection={connection}>
      <Toaster />
      <ShellProblemToast />
    </ConnectionProvider>,
  );
  return { connection, view };
}

describe('ShellProblemToast', () => {
  it('should say nothing while the commands run with the functions of the user\'s shell', async () => {
    const { connection } = mount();

    act(() => connection.emitEvent({ type: 'shell.status', problem: null }));
    act(() => connection.emitEvent({ type: 'pong' }));

    await act(async () => undefined);
    expect(screen.queryByText(/setup/)).not.toBeInTheDocument();
  });

  it.each([
    ['unsupported', 'fish', 'ARC loads the functions and aliases of zsh and bash only'],
    ['failed', 'zsh', 'ARC could not run the startup files of zsh'],
    ['timedOut', 'zsh', 'took longer than 10 seconds'],
  ] as const)('should say why when the reason is %s', async (reason, shell, text) => {
    const { connection } = mount();

    act(() => connection.emitEvent({ type: 'shell.status', problem: reason === 'timedOut' ? { shell, reason, seconds: 10 } : { shell, reason } }));

    expect(await screen.findByText(`Commands run without your ${shell} setup`)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(text))).toBeInTheDocument();
  });

  it('should not show a closed notice again for the same problem, but for another one, and go once fixed', async () => {
    const { connection, view } = mount();
    act(() => connection.emitEvent({ type: 'shell.status', problem: { shell: 'zsh', reason: 'failed' } }));
    await screen.findByText('Commands run without your zsh setup');

    await userEvent.setup().click(screen.getByRole('button', { name: /close/i }));
    await waitFor(() => expect(screen.queryByText('Commands run without your zsh setup')).not.toBeInTheDocument());
    act(() => connection.emitEvent({ type: 'shell.status', problem: { shell: 'zsh', reason: 'failed' } }));
    await act(async () => undefined);
    expect(screen.queryByText('Commands run without your zsh setup')).not.toBeInTheDocument();

    act(() => connection.emitEvent({ type: 'shell.status', problem: { shell: 'zsh', reason: 'timedOut', seconds: 10 } }));
    expect(await screen.findByText(/took longer than 10 seconds/)).toBeInTheDocument();
    act(() => connection.emitEvent({ type: 'shell.status', problem: null }));
    await waitFor(() => expect(screen.queryByText(/took longer than 10 seconds/)).not.toBeInTheDocument());

    act(() => connection.emitEvent({ type: 'shell.status', problem: { shell: 'bash', reason: 'failed' } }));
    await screen.findByText('Commands run without your bash setup');
    view.unmount();
  });
});
