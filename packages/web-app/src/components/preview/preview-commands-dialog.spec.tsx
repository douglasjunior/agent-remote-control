import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { RecordedPreviewCommands } from '@agent-remote-control/protocol/project-preview';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { summary } from '../../test/artifact-fixtures.js';
import { closeDialogWithEscape } from '../../test/dialog.js';
import { chooseFromPreviewMenu } from '../../test/preview-menu.js';
import { openConversation, type AppHarness } from '../../test/render-app.js';


const COMMANDS: RecordedPreviewCommands = {
  setup: [{ name: 'install', command: 'pnpm install --frozen-lockfile' }],
  services: [
    { name: 'api', web: false, command: 'pnpm start --port {port}', cleanupCommand: null, prepareCommand: 'pnpm migrate', buildCommand: null },
    { name: 'web', web: true, command: 'vite --port {port}', cleanupCommand: null, prepareCommand: null, buildCommand: 'pnpm build' },
  ],
};

function configured(project = 'shop'): ServerEvent {
  return { type: 'preview.state', project, mode: 'dev', configured: true, previews: [{ name: 'web', bundled: true }], state: { status: 'stopped', reason: 'not-started' } };
}

function sent<Type extends ClientCommand['type']>(app: AppHarness, type: Type): Extract<ClientCommand, { type: Type }>[] {
  return app.connection.sent.filter((command): command is Extract<ClientCommand, { type: Type }> => command.type === type);
}

async function openDialog(commands: RecordedPreviewCommands | null = COMMANDS) {
  const user = userEvent.setup();
  const app = openConversation();
  act(() => {
    app.connection.emitEvent({ type: 'projects.list', projects: ['shop'] });
    app.connection.emitEvent({ type: 'artifacts.list', conversationId: 'c1', artifacts: [summary({ id: 'T-1', title: 'Setup', projectName: 'shop' })] });
  });
  await user.click(await screen.findByRole('button', { name: 'Show preview' }));
  const panel = await screen.findByRole('complementary', { name: 'Preview' });
  expect(within(panel).queryByRole('button', { name: 'More preview options' })).not.toBeInTheDocument();
  act(() => app.connection.emitEvent(configured()));
  await chooseFromPreviewMenu(user, panel, 'Preview commands');
  const [get] = sent(app, 'project.preview.get');
  act(() => app.connection.emitEvent({ type: 'project.preview', requestId: get.requestId, project: 'shop', commands, revision: commands === null ? null : 'r1' }));
  return { user, app, dialog: screen.getByRole('dialog', { name: 'Preview commands' }) };
}

function answer(app: AppHarness, result: Extract<ServerEvent, { type: 'project.preview.result' }>['result']): void {
  const save = sent(app, 'project.preview.save').at(-1)!;
  act(() => app.connection.emitEvent({ type: 'project.preview.result', requestId: save.requestId, project: 'shop', result }));
}

describe('PreviewCommandsDialog', () => {
  it('should show the commands of each setup step and service, a build only for a page, and save what changed', async () => {
    const { user, app, dialog } = await openDialog();

    expect(within(dialog).getByLabelText('install')).toHaveValue('pnpm install --frozen-lockfile');
    const api = within(dialog).getByRole('group', { name: 'api' });
    expect(within(api).getByLabelText('Preparation (optional, runs before the command)')).toHaveValue('pnpm migrate');
    expect(within(api).queryByLabelText('Build (optional, for the bundled preview)')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();

    const command = within(api).getByLabelText('Command');
    await user.clear(command);
    await user.type(command, 'pnpm lint && pnpm start --port {{port}');
    await user.clear(within(api).getByLabelText('Preparation (optional, runs before the command)'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(sent(app, 'project.preview.save')).toEqual([
      {
        type: 'project.preview.save',
        requestId: expect.any(String),
        project: 'shop',
        revision: 'r1',
        commands: {
          setup: [{ name: 'install', command: 'pnpm install --frozen-lockfile' }],
          services: [
            { name: 'api', command: 'pnpm lint && pnpm start --port {port}', cleanupCommand: '', prepareCommand: '', buildCommand: null },
            { name: 'web', command: 'vite --port {port}', cleanupCommand: '', prepareCommand: '', buildCommand: 'pnpm build' },
          ],
        },
      },
    ]);
    expect(within(dialog).getByRole('button', { name: 'Saving…' })).toBeDisabled();
    act(() => app.connection.emitEvent({ type: 'preview.changed', project: 'shop', previews: [{ name: 'web', bundled: true }] }));
    answer(app, { outcome: 'saved', revision: 'r2' });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('Saved. The previews of this project start again with these commands.')).toBeInTheDocument();
  });

  it('should show a broken rule under its field, and one of no field above them', async () => {
    const { user, app, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('install'), ' ');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    answer(app, {
      outcome: 'invalid',
      issues: [
        { path: ['services', 1, 'command'], reason: 'Service "web" shows a page, so its command must listen on {port}', code: 'projectPreview.webNeedsPort', params: { service: 'web' } },
        { path: ['services', 0, 'dependsOn'], reason: 'Service "api" depends on "db", which is not a service' },
      ],
    });

    const command = within(within(dialog).getByRole('group', { name: 'web' })).getByLabelText('Command');
    expect(command).toHaveAttribute('aria-invalid', 'true');
    expect(command).toHaveAccessibleDescription('Service "web" shows a page, so its command must listen on {port}');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Fix these before saving:Service "api" depends on "db", which is not a service');
  });

  it('should offer the latest commands when the preview changed meanwhile, dropping the edits', async () => {
    const { user, app, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('install'), ' --prefer-offline');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    answer(app, { outcome: 'conflict', commands: { ...COMMANDS, setup: [{ name: 'install', command: 'npm ci' }] }, revision: 'r3' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('These commands changed since you opened them.');
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest' }));

    expect(within(dialog).getByLabelText('install')).toHaveValue('npm ci');
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('install'), ' --ignore-scripts');
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(sent(app, 'project.preview.save').at(-1)).toMatchObject({ revision: 'r3', commands: { setup: [{ name: 'install', command: 'npm ci --ignore-scripts' }] } });
  });

  it('should read the commands again when they change elsewhere, and over edits offer what it read', async () => {
    const { user, app, dialog } = await openDialog();

    act(() => app.connection.emitEvent({ type: 'preview.changed', project: 'shop', previews: [{ name: 'web', bundled: true }] }));
    expect(sent(app, 'project.preview.get')).toHaveLength(2);
    act(() => app.connection.emitEvent({ type: 'project.preview', requestId: sent(app, 'project.preview.get')[1].requestId, project: 'shop', commands: { ...COMMANDS, setup: [{ name: 'install', command: 'yarn' }] }, revision: 'r2' }));
    expect(within(dialog).getByLabelText('install')).toHaveValue('yarn');

    await user.type(within(dialog).getByLabelText('install'), ' --frozen-lockfile');
    act(() => app.connection.emitEvent({ type: 'preview.changed', project: 'shop', previews: [{ name: 'web', bundled: true }] }));
    act(() => app.connection.emitEvent({ type: 'project.preview', requestId: sent(app, 'project.preview.get')[2].requestId, project: 'shop', commands: { ...COMMANDS, setup: [{ name: 'install', command: 'yarn' }] }, revision: 'r2' }));
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('install')).toHaveValue('yarn --frozen-lockfile');

    act(() => app.connection.emitEvent({ type: 'preview.changed', project: 'shop', previews: [{ name: 'web', bundled: true }] }));
    act(() => app.connection.emitEvent({ type: 'project.preview', requestId: sent(app, 'project.preview.get')[3].requestId, project: 'shop', commands: { ...COMMANDS, setup: [{ name: 'install', command: 'bun install' }] }, revision: 'r4' }));
    expect(within(dialog).getByLabelText('install')).toHaveValue('yarn --frozen-lockfile');
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest' }));

    expect(within(dialog).getByLabelText('install')).toHaveValue('bun install');
    expect(sent(app, 'project.preview.get')).toHaveLength(4);
  });

  it('should say why a save failed, and that the connection closed before the server answered', async () => {
    const { user, app, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('install'), ' ');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    answer(app, { outcome: 'refused', reason: 'Unknown project "shop"', code: 'preview.unknownProject', params: { project: 'shop' } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Unknown project "shop"');

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    act(() => app.connection.emitStatus('closed'));

    expect(within(dialog).getByRole('alert')).toHaveTextContent('The connection closed before the server answered. Try again.');
  });

  it('should say when the project has no preview recorded, or the server would not read it, and close on cancel', async () => {
    const { user, dialog } = await openDialog(null);
    expect(within(dialog).getByText('This project has no preview recorded yet.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await chooseFromPreviewMenu(user, document.body, 'Preview commands');
    await closeDialogWithEscape(user);
  });

  it('should show why the server would not read the commands', async () => {
    const user = userEvent.setup();
    const app = openConversation();
    act(() => {
      app.connection.emitEvent({ type: 'projects.list', projects: ['shop'] });
      app.connection.emitEvent({ type: 'artifacts.list', conversationId: 'c1', artifacts: [summary({ id: 'T-1', title: 'Setup', projectName: 'shop' })] });
    });
    await user.click(await screen.findByRole('button', { name: 'Show preview' }));
    act(() => app.connection.emitEvent(configured()));
    await chooseFromPreviewMenu(user, document.body, 'Preview commands');
    const [get] = sent(app, 'project.preview.get');

    act(() => app.connection.emitEvent({ type: 'project.preview.result', requestId: get.requestId, project: 'shop', result: { outcome: 'refused', reason: 'Unknown project "shop"', code: 'preview.unknownProject', params: { project: 'shop' } } }));

    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Unknown project "shop"');
  });
});
