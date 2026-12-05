import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { emitAvailability, emitStatus, sentOfType } from '../../test/auth-fixtures.js';
import { renderApp } from '../../test/render-app.js';


function openAgents() {
  const app = renderApp('/settings/agents');
  act(() => app.connection.emitEvent({ type: 'settings', settings: [] }));
  return { ...app, user: userEvent.setup() };
}

const rowOf = (name: string) => screen.getByText(name, { selector: 'span.truncate' }).closest('li')!;

describe('AgentAvailability', () => {
  it('should ask for the agents when the section opens, saying so until the answer', () => {
    const { connection } = openAgents();

    expect(sentOfType(connection, 'agents.availability')).toEqual([{ type: 'agents.availability' }]);
    expect(screen.getByText('Looking for the agents…')).toBeInTheDocument();
  });

  it('should show one row per agent, installed or not', () => {
    const { connection } = openAgents();
    emitAvailability(connection, ['claude', true], ['codex', true], ['cursor', false], ['agy', false]);

    expect(screen.queryByText('Looking for the agents…')).not.toBeInTheDocument();
    expect(within(rowOf('Claude Code')).getByText('Installed')).toBeInTheDocument();
    expect(within(rowOf('OpenAI Codex')).getByText('Installed')).toBeInTheDocument();
    expect(within(rowOf('Cursor')).getByText('Not installed')).toBeInTheDocument();
    expect(within(rowOf('Antigravity')).getByText('Not installed')).toBeInTheDocument();
  });

  it('should give a missing agent the install instructions in the browser and "Check again", and no sign-in', () => {
    const { connection } = openAgents();
    emitAvailability(connection, ['cursor', false]);
    emitStatus(connection, ['cursor', 'unauthenticated']);

    const cursor = rowOf('Cursor');
    const link = within(cursor).getByRole('link', { name: 'How to install Cursor' });
    expect(link).toHaveTextContent('How to install');
    expect(link).toHaveAttribute('href', 'https://example.com/install/cursor');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(cursor).getByRole('button', { name: 'Check again' })).toBeInTheDocument();
    expect(within(cursor).queryByRole('button', { name: /uthenticate/ })).not.toBeInTheDocument();
  });

  it('should show the sign-in in the row of an installed agent, with neither instructions nor "Check again"', () => {
    const { connection } = openAgents();
    emitAvailability(connection, ['claude', true]);
    emitStatus(connection, ['claude', 'unauthenticated']);

    const claude = rowOf('Claude Code');
    expect(within(claude).getByRole('button', { name: 'Authenticate Claude Code' })).toBeInTheDocument();
    expect(within(claude).queryByRole('link')).not.toBeInTheDocument();
    expect(within(claude).queryByRole('button', { name: 'Check again' })).not.toBeInTheDocument();
  });

  it('should ask the server to read the PATH again on "Check again" and show an agent that appears', async () => {
    const { connection, user } = openAgents();
    emitAvailability(connection, ['claude', false]);

    await user.click(screen.getByRole('button', { name: 'Check again' }));
    expect(sentOfType(connection, 'agents.availability')).toContainEqual({ type: 'agents.availability', refresh: true });
    emitAvailability(connection, ['claude', true]);

    expect(within(rowOf('Claude Code')).getByText('Installed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check again' })).not.toBeInTheDocument();
  });
});
