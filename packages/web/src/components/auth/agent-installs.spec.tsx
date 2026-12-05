import type { AgentInstallInfo } from '@agent-remote-control/protocol/agent-install';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { sentOfType } from '../../test/auth-fixtures.js';
import type { FakeServerConnection } from '../../test/fake-server-connection.js';
import { renderApp } from '../../test/render-app.js';


const CLAUDE: AgentInstallInfo = { agentId: 'claude', displayName: 'Claude Code', installed: true, version: '2.1.0' };
const CODEX: AgentInstallInfo = { agentId: 'codex', displayName: 'OpenAI Codex', installed: true };
const CURSOR: AgentInstallInfo = { agentId: 'cursor', displayName: 'Cursor', installed: false, instructionsUrl: 'https://cursor.com/docs/cli/installation' };
const AGY: AgentInstallInfo = { agentId: 'agy', displayName: 'Antigravity', installed: false };

function openAgents() {
  const app = renderApp('/settings/agents');
  act(() => app.connection.emitEvent({ type: 'settings', settings: [] }));
  return { ...app, user: userEvent.setup() };
}

const emitInstalls = (connection: FakeServerConnection, ...agents: AgentInstallInfo[]) =>
  act(() => connection.emitEvent({ type: 'agents.installs', agents }));

const rowOf = (name: string) => screen.getByText(name, { selector: 'span.truncate' }).closest('li')!;

describe('AgentInstalls', () => {
  it('should ask for the agents when the connection opens, saying so until the answer', () => {
    const { connection } = openAgents();

    expect(sentOfType(connection, 'agents.installs')).toEqual([{ type: 'agents.installs' }]);
    expect(screen.getByText('Looking for the agents…')).toBeInTheDocument();
  });

  it('should show the version of an installed agent and the instructions of a missing one', () => {
    const { connection } = openAgents();
    emitInstalls(connection, CLAUDE, CODEX, CURSOR, AGY);

    const claude = rowOf('Claude Code');
    expect(within(claude).getByText('Installed')).toBeInTheDocument();
    expect(within(claude).getByText('2.1.0')).toBeInTheDocument();
    expect(within(rowOf('OpenAI Codex')).getByText('Installed')).toBeInTheDocument();
    const cursor = rowOf('Cursor');
    expect(within(cursor).getByText('Not installed')).toBeInTheDocument();
    const link = within(cursor).getByRole('link', { name: 'Install instructions for Cursor' });
    expect(link).toHaveAttribute('href', 'https://cursor.com/docs/cli/installation');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(rowOf('Antigravity')).queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Install |Update/ })).not.toBeInTheDocument();
  });

  it('should ask the server to check the PATH again', async () => {
    const { connection, user } = openAgents();

    await user.click(screen.getByRole('button', { name: 'Check again' }));

    expect(sentOfType(connection, 'agents.installs')).toContainEqual({ type: 'agents.installs', refresh: true });
  });
});
