import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { renderApp } from '../../test/render-app.js';


afterEach(() => {
  act(() => toast.dismiss());
});

async function openDialog() {
  const user = userEvent.setup();
  const app = renderApp('/');
  await user.click(await screen.findByRole('button', { name: 'New project' }));
  const dialog = await screen.findByRole('dialog');
  return { user, app, dialog };
}

function lastCommand(app: ReturnType<typeof renderApp>) {
  return app.connection.sent.findLast(command => command.type === 'project.create');
}

describe('NewProjectDialog', () => {
  it('should keep Create disabled until the project has a name', async () => {
    const { user, dialog } = await openDialog();
    const create = within(dialog).getByRole('button', { name: 'Create project' });
    expect(create).toBeDisabled();

    await user.type(within(dialog).getByLabelText('Name'), 'My shop');

    expect(create).toBeEnabled();
  });

  it('should send the template and the name, then close and tell the project is ready', async () => {
    const { user, app, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('Name'), '  My shop ');

    await user.click(within(dialog).getByRole('button', { name: 'Create project' }));

    const command = lastCommand(app);
    expect(command).toEqual({ type: 'project.create', requestId: expect.any(String), template: 'web-app', name: 'My shop' });
    expect(within(dialog).getByRole('button', { name: 'Creating…' })).toBeDisabled();
    act(() => app.connection.emitEvent({ type: 'project.result', requestId: (command as { requestId: string }).requestId, ok: true, project: 'my-shop' }));
    expect(await screen.findByText('Project "my-shop" is ready')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should warn with the output of a setup that failed', async () => {
    const { user, app, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('Name'), 'shop');
    await user.click(within(dialog).getByRole('button', { name: 'Create project' }));

    act(() => app.connection.emitEvent({
      type: 'project.result',
      requestId: (lastCommand(app) as { requestId: string }).requestId,
      ok: true,
      project: 'shop',
      setupError: 'pnpm: command not found',
    }));

    expect(await screen.findByText('Project "shop" was created, but installing its dependencies failed')).toBeInTheDocument();
    expect(screen.getByText('pnpm: command not found')).toBeInTheDocument();
  });

  it('should show the reason a project was refused and let the user try again', async () => {
    const { user, app, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('Name'), 'api');
    await user.click(within(dialog).getByRole('button', { name: 'Create project' }));

    act(() => app.connection.emitEvent({
      type: 'project.result',
      requestId: (lastCommand(app) as { requestId: string }).requestId,
      ok: false,
      error: 'A project named "api" already exists',
    }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('A project named "api" already exists');
    expect(within(dialog).getByRole('button', { name: 'Create project' })).toBeEnabled();
  });

  it('should ignore the result of another request', async () => {
    const { user, app, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('Name'), 'shop');
    await user.click(within(dialog).getByRole('button', { name: 'Create project' }));

    act(() => app.connection.emitEvent({ type: 'project.result', requestId: 'someone-else', ok: true, project: 'blog' }));

    expect(within(dialog).getByRole('button', { name: 'Creating…' })).toBeInTheDocument();
  });

  it('should stop waiting when the connection drops', async () => {
    const { user, app, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('Name'), 'shop');
    await user.click(within(dialog).getByRole('button', { name: 'Create project' }));

    act(() => app.connection.emitStatus('closed'));

    expect(within(dialog).getByRole('button', { name: 'Create project' })).toBeDisabled();
    act(() => app.connection.emitStatus('open'));
    expect(within(dialog).getByRole('button', { name: 'Create project' })).toBeEnabled();
  });

  it('should send the template the user picks', async () => {
    const { user, app, dialog } = await openDialog();
    await user.click(within(dialog).getByRole('radio', { name: /Web app/ }));
    await user.type(within(dialog).getByLabelText('Name'), 'shop');

    await user.click(within(dialog).getByRole('button', { name: 'Create project' }));

    expect(lastCommand(app)).toMatchObject({ template: 'web-app' });
  });

  it('should close on Escape, but not while the project is being created', async () => {
    const { user, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('Name'), 'shop');
    await user.click(within(dialog).getByRole('button', { name: 'Create project' }));

    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('should close on Escape', async () => {
    const { user } = await openDialog();

    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('should close on Cancel', async () => {
    const { user, dialog } = await openDialog();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
