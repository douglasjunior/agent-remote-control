import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { AppHost, MicrophonePermission } from '../host/app-host.js';
import { initializeI18n } from '../i18n/i18n.js';
import { emitStatus } from '../test/auth-fixtures.js';
import { fakeDesktopApi } from '../test/fake-desktop-api.js';
import { audioInput, FakeMediaDevices } from '../test/fake-media-devices.js';
import { FakeMicrophone } from '../test/fake-microphone.js';
import { AT, openConversation, renderApp, roleProfiles, userEntry } from '../test/render-app.js';
import { browserHost, desktopHost } from '../test/test-host.js';


describe('ConversationView', () => {
  it('should request history, profiles and agents when opened', () => {
    const { connection } = openConversation();
    expect(connection.sent).toContainEqual({ type: 'conversation.history', conversationId: 'c1' });
    expect(connection.sent).toContainEqual({ type: 'profiles.get', conversationId: 'c1' });
    expect(connection.sent).toContainEqual({ type: 'agents.list' });
  });

  it('should show the title and the restored history', () => {
    openConversation({ entries: [userEntry('u1', 'hello there')] });
    expect(screen.getByRole('heading', { name: 'My task' })).toBeInTheDocument();
    expect(screen.getByText('hello there')).toBeInTheDocument();
  });

  it('should fall back to a generic title for an unknown conversation', () => {
    openConversation();
    expect(screen.getByRole('heading', { name: 'My task' })).toBeInTheDocument();
  });

  it('should upsert streamed entries in place', () => {
    const { connection } = openConversation();
    act(() => {
      connection.emitEvent({ type: 'conversation.entry', conversationId: 'c1', entry: { id: 'i1', at: AT, type: 'interim', text: 'draft' }, position: 0 });
      connection.emitEvent({ type: 'conversation.entry', conversationId: 'c1', entry: userEntry('u1', 'after'), position: 1 });
      connection.emitEvent({ type: 'conversation.entry', conversationId: 'c1', entry: { id: 'i1', at: AT, type: 'interim', text: 'final' }, position: 0 });
    });
    expect(screen.queryByText('draft')).not.toBeInTheDocument();
    expect(screen.getByText('final')).toBeInTheDocument();
    expect(screen.getByText('after')).toBeInTheDocument();
  });

  it('should group activity into a collapsed section labeled by progress', async () => {
    const user = userEvent.setup();
    const { connection } = openConversation({
      entries: [
        { id: 't1', at: AT, type: 'thought', role: 'CEO', text: 'thinking hard' },
        { id: 't2', at: AT, type: 'thought', role: 'CEO', text: 'hidden', removed: true },
        { id: 'x1', at: AT, type: 'tool', role: 'CEO', title: 'Read file', status: 'completed' },
        { id: 'x2', at: AT, type: 'tool', role: 'CEO', title: 'Run tests', status: 'failed' },
        { id: 'x3', at: AT, type: 'tool', role: 'CEO', title: 'Lint', status: 'in_progress' },
      ],
    });
    act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'running' }));

    const trigger = screen.getByRole('button', { name: /CEO.*Running project commands….*\(4 steps\)/ });
    expect(screen.queryByText('Reading files')).not.toBeInTheDocument();
    await user.click(trigger);
    expect(screen.getByText('Thinking')).toBeInTheDocument();
    expect(screen.getByTitle('Read file')).toBeInTheDocument();
    expect(screen.getByText('thinking hard')).toBeInTheDocument();
    expect(screen.queryByText('hidden')).not.toBeInTheDocument();
    expect(screen.getByLabelText('completed')).toBeInTheDocument();
    expect(screen.getByLabelText('failed')).toBeInTheDocument();
    expect(screen.getByLabelText('running')).toBeInTheDocument();

    act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'idle' }));
    expect(screen.getByRole('button', { name: /CEO.*Show details.*\(4 steps\)/ })).toBeInTheDocument();
  });

  it('should use the singular for a single step', () => {
    openConversation({ entries: [{ id: 'x1', at: AT, type: 'tool', role: 'CEO', title: 'One', status: 'completed' }] });
    expect(screen.getByRole('button', { name: /Show details.*\(1 step\)/ })).toBeInTheDocument();
  });

  it('should write the effort of the footer in the language of the interface', () => {
    initializeI18n('es');
    openConversation({
      entries: [
        {
          id: 'r1', at: AT, type: 'agent_response', status: 'completed', response: 'hi',
          agentInfo: { roleName: 'Tech Lead', agentName: 'Codex', modelName: 'gpt', effortId: 'low', effortName: 'Low' },
        },
      ],
    });
    expect(screen.getByText('Tech Lead · Codex · gpt · Bajo')).toBeInTheDocument();
  });

  it('should name the agent of the footer as the login check lists it', () => {
    const { connection } = openConversation({
      entries: [
        {
          id: 'r1', at: AT, type: 'agent_response', status: 'completed', response: 'hi',
          agentInfo: { roleName: 'CEO', agentName: 'claude', modelName: 'Sonnet' },
        },
      ],
    });
    expect(screen.getByText('CEO · claude · Sonnet')).toBeInTheDocument();
    emitStatus(connection, ['claude', 'authenticated']);
    expect(screen.getByText('CEO · Claude Code · Sonnet')).toBeInTheDocument();
  });

  it('should render agent responses with the footer, failures and cancellations', () => {
    const agentInfo = { roleName: 'Tech Lead', agentName: 'Codex', modelName: 'gpt', effortName: 'high' };
    openConversation({
      entries: [
        { id: 'r1', at: AT, type: 'agent_response', status: 'completed', response: '**bold** text', agentInfo },
        { id: 'r2', at: AT, type: 'agent_response', status: 'failed', response: '', errorMessage: 'it broke' },
        { id: 'r3', at: AT, type: 'agent_response', status: 'failed', response: '' },
        { id: 'r4', at: AT, type: 'agent_response', status: 'cancelled', response: 'partial' },
      ],
    });
    expect(screen.getByText('bold')).toBeInTheDocument();
    expect(screen.getByText('Tech Lead · Codex · gpt · high')).toBeInTheDocument();
    expect(screen.getByText('it broke')).toBeInTheDocument();
    expect(screen.getByText('The agent failed.')).toBeInTheDocument();
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
  });

  it('should render each delegation as one handoff card and show notices', async () => {
    const user = userEvent.setup();
    openConversation({
      entries: [
        { id: 'd1', at: AT, type: 'delegation', delegationId: '1:TECH_LEAD', phase: 'started', round: 1, role: 'TECH_LEAD', roleName: 'Tech Lead Agent', prompt: 'Do the work', summary: 'Planning the login', projectName: 'app' },
        { id: 'd2', at: AT, type: 'delegation', delegationId: '1:TECH_LEAD', phase: 'finished', round: 1, role: 'TECH_LEAD', roleName: 'Tech Lead Agent', prompt: 'Do the work', summary: 'Planning the login', response: 'all done', durationMs: 550_000 },
        { id: 'd3', at: AT, type: 'delegation', delegationId: '2:DEVELOPER', phase: 'started', round: 2, role: 'DEVELOPER', roleName: 'Developer Agent', prompt: 'Do the work', summary: 'Building the login' },
        { id: 'd4', at: AT, type: 'delegation', delegationId: '2:DEVELOPER', phase: 'failed', round: 2, role: 'DEVELOPER', roleName: 'Developer Agent', prompt: 'Do the work', summary: 'Building the login', errorMessage: 'compiler exploded', durationMs: 4000 },
        { id: 'n1', at: AT, type: 'notice', level: 'info', text: 'fyi' },
        { id: 'n2', at: AT, type: 'notice', level: 'warning', text: 'careful' },
        { id: 'n3', at: AT, type: 'notice', level: 'error', text: 'bad' },
      ],
    });
    const feed = within(screen.getByTestId('message-viewport'));
    expect(feed.getByText(/Planning the login/)).toBeInTheDocument();
    expect(feed.getByText('9m 10s')).toBeInTheDocument();
    expect(feed.getByText('Failed · 4 s')).toBeInTheDocument();
    expect(feed.queryByText('all done')).not.toBeInTheDocument();
    await user.click(feed.getByRole('button', { name: 'See the result' }));
    expect(feed.getByText('all done')).toBeInTheDocument();
    expect(feed.queryByText('compiler exploded')).not.toBeInTheDocument();
    await user.click(feed.getByRole('button', { name: 'See what went wrong' }));
    expect(feed.getByText('compiler exploded')).toBeInTheDocument();
    expect(screen.getByText('fyi')).toBeInTheDocument();
    expect(screen.getByText('careful')).toBeInTheDocument();
    expect(screen.getByText('bad')).toBeInTheDocument();
  });

  it('should hide the not-configured warning once the conversation is configured', () => {
    const warning = { id: 'not-configured', at: AT, type: 'notice' as const, level: 'warning' as const, text: 'Choose an agent, model and effort for this conversation before sending messages.' };
    const { connection } = openConversation({ configured: false, entries: [warning] });
    expect(screen.getByText(/Choose an agent, model and effort/)).toBeInTheDocument();

    act(() => connection.emitEvent({ type: 'profiles', conversationId: 'c1', configured: true, profiles: roleProfiles, customized: false }));
    expect(screen.queryByText(/Choose an agent, model and effort/)).not.toBeInTheDocument();
  });

  it('should show what a working agent does in its delegation row and keep its steps inside', async () => {
    const user = userEvent.setup();
    const { connection } = openConversation({
      entries: [
        userEntry('u1'),
        { id: 'a1', at: AT, type: 'delegation', delegationId: '1:DEVELOPER', phase: 'started', round: 1, role: 'DEVELOPER', roleName: 'Developer Agent', prompt: 'Do the work', summary: 'Building the API' },
        { id: 't1', at: AT, type: 'tool', role: 'DEVELOPER', title: 'Read file', status: 'completed' },
        { id: 't2', at: AT, type: 'thought', role: 'DEVELOPER', text: 'Looking at the router' },
      ],
    });
    act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'running' }));

    const feed = within(screen.getByTestId('message-viewport'));
    expect(within(screen.getByRole('region', { name: 'Your squad' })).getByText('Thinking')).toBeInTheDocument();
    expect(feed.queryByText('Looking at the router')).not.toBeInTheDocument();
    await user.click(feed.getByRole('button', { name: 'See the steps' }));
    expect(feed.getByText('Looking at the router')).toBeInTheDocument();
  });

  it('should show what the CEO asked of an agent when its delegation opens', async () => {
    const user = userEvent.setup();
    openConversation({
      entries: [
        userEntry('u1'),
        { id: 'a1', at: AT, type: 'delegation', delegationId: '1:DEVELOPER', phase: 'started', round: 1, role: 'DEVELOPER', roleName: 'Developer Agent', prompt: 'Build the **login** screen', summary: 'Building the login' },
      ],
    });
    const feed = within(screen.getByTestId('message-viewport'));

    expect(feed.queryByText('Prompt from the CEO')).not.toBeInTheDocument();
    await user.click(feed.getByRole('button', { name: 'See the prompt' }));

    expect(feed.getByText('Prompt from the CEO')).toBeInTheDocument();
    expect(feed.getByText('login')).toBeInTheDocument();
  });

  it('should show the new instructions the CEO sent an agent at work, under the latest summary', async () => {
    const user = userEvent.setup();
    openConversation({
      entries: [
        userEntry('u1'),
        { id: 'a1', at: AT, type: 'delegation', delegationId: '1:DEVELOPER', phase: 'started', round: 1, role: 'DEVELOPER', roleName: 'Developer Agent', prompt: 'Build the login screen', summary: 'Building the login' },
        { id: 'a2', at: AT, type: 'delegation', delegationId: '1:DEVELOPER', phase: 'steered', round: 2, role: 'DEVELOPER', roleName: 'Developer Agent', prompt: 'Add its tests too', summary: 'Building the login with tests' },
      ],
    });
    const feed = within(screen.getByTestId('message-viewport'));

    await user.click(feed.getByRole('button', { name: 'See the prompt' }));

    expect(feed.getByText('Building the login with tests')).toBeInTheDocument();
    expect(feed.getByText('New instruction from the CEO')).toBeInTheDocument();
    expect(feed.getByText('Add its tests too')).toBeInTheDocument();
  });

  it('should open a delegation stored without a prompt empty', async () => {
    const user = userEvent.setup();
    openConversation({
      entries: [
        userEntry('u1'),
        { id: 'a1', at: AT, type: 'delegation', delegationId: '1:DEVELOPER', phase: 'started', round: 1, role: 'DEVELOPER', roleName: 'Developer Agent', prompt: '', summary: 'Building the login' },
      ],
    });
    const feed = within(screen.getByTestId('message-viewport'));

    await user.click(feed.getByRole('button', { name: 'See the prompt' }));

    expect(feed.queryByText('Prompt from the CEO')).not.toBeInTheDocument();
  });

  it('should keep a cancelled delegation stopped while a later turn runs', () => {
    const started = { at: AT, type: 'delegation', delegationId: '1:DEVELOPER', round: 1, role: 'DEVELOPER', roleName: 'Developer Agent', prompt: 'Do the work', summary: 'Building the API' } as const;
    const { connection } = openConversation({
      entries: [
        userEntry('u1'),
        { ...started, id: 'a1', phase: 'started' },
        { ...started, id: 'a2', phase: 'cancelled', durationMs: 1000 },
        { id: 'r1', at: AT, type: 'agent_response', status: 'cancelled', response: '' },
        userEntry('u2'),
      ],
    });
    act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'running' }));

    const row = within(screen.getByTestId('message-viewport')).getByRole('region', { name: 'Delegation' }).firstElementChild;
    expect(row).toHaveAttribute('data-status', 'stopped');
    expect(row).toHaveTextContent('Stopped');
    expect(screen.getByRole('region', { name: 'Your squad' }).querySelector('[data-role="DEVELOPER"]')).toHaveAttribute('data-state', 'idle');
  });

  it('should show a delegation that started without steps as working', () => {
    const { connection } = openConversation({
      entries: [
        userEntry('u1'),
        { id: 'a1', at: AT, type: 'delegation', delegationId: '1:DEVELOPER', phase: 'started', round: 1, role: 'DEVELOPER', roleName: 'Developer Agent', prompt: 'Do the work', summary: 'Building the API' },
      ],
    });
    act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'running' }));

    expect(within(screen.getByRole('region', { name: 'Your squad' })).getByText('Starting')).toBeInTheDocument();
    expect(within(screen.getByTestId('message-viewport')).getByRole('region', { name: 'Delegation' }).firstElementChild).toHaveAttribute('data-status', 'working');
  });

  it('should introduce the team in an empty conversation and offer a request to start from', async () => {
    const user = userEvent.setup();
    openConversation();

    expect(screen.getByRole('heading', { name: 'Meet your team' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Fix the failing tests/ }));

    const field = screen.getByLabelText('Message');
    expect(field).toHaveValue('Fix the failing tests');
    expect(field).toHaveFocus();
  });

  it('should list agents that worked together one line each and stop the clock when the turn ends', () => {
    openConversation({
      entries: [
        userEntry('u1'),
        { id: 'a1', at: AT, type: 'delegation', delegationId: '1:DEVELOPER', phase: 'started', round: 1, role: 'DEVELOPER', roleName: 'Developer Agent', prompt: 'Do the work', summary: 'Building the API' },
        { id: 'a2', at: AT, type: 'delegation', delegationId: '1:CODE_REVIEWER', phase: 'started', round: 1, role: 'CODE_REVIEWER', roleName: 'Reviewer', prompt: 'Do the work', summary: 'Reviewing the docs' },
        { id: 'a3', at: AT, type: 'delegation', delegationId: '1:CODE_REVIEWER', phase: 'finished', round: 1, role: 'CODE_REVIEWER', roleName: 'Reviewer', prompt: 'Do the work', summary: 'Reviewing the docs', durationMs: 1000 },
        { id: 'r1', at: AT, type: 'agent_response', status: 'completed', response: 'All done' },
      ],
    });

    const feed = within(screen.getByTestId('message-viewport'));
    expect(feed.getByRole('region', { name: 'Delegation' }).children).toHaveLength(2);
    expect(feed.getByText('Stopped')).toBeInTheDocument();
    expect(feed.getByText(/2 agents/)).toBeInTheDocument();
  });

  it('should show a round at once and send structured answers to each question in any order', async () => {
    const user = userEvent.setup();
    const { connection } = openConversation({
      entries: [
        { id: 'q1', at: AT, type: 'question', askerRole: 'CEO', askerRoleName: 'CEO', text: 'Old question', options: ['A'], number: 1, total: 1, closed: true },
        { id: 'q2', at: AT, type: 'question', askerRole: 'TECH_LEAD', askerRoleName: 'Tech Lead', text: 'Pick one', rationale: 'because', options: ['Yes', 'No'], number: 1, total: 2, closed: false },
        { id: 'q3', at: AT, type: 'question', askerRole: 'TECH_LEAD', askerRoleName: 'Tech Lead', text: 'Explain', options: [], number: 2, total: 2, closed: false },
      ],
    });
    expect(document.body).toHaveTextContent('Question 1 of 2');
    expect(document.body).toHaveTextContent('Question 2 of 2');
    expect(screen.getByText('because')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'A' })).not.toBeInTheDocument();
    expect(screen.getByText('Old question')).toBeInTheDocument();

    const input = screen.getByLabelText('Your answer to question 2');
    await user.type(input, ' free text {Enter}');
    expect(connection.sent).toContainEqual({
      type: 'question.answer', conversationId: 'c1', questionId: 'q3', answer: { kind: 'text', text: 'free text' },
    });
    expect(input).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'No' }));
    expect(connection.sent).toContainEqual({
      type: 'question.answer', conversationId: 'c1', questionId: 'q2', answer: { kind: 'option', optionIndex: 2 },
    });
  });

  it('should retry now or stop retrying from the card of a failed turn, and not say the CEO is thinking while it waits', async () => {
    const user = userEvent.setup();
    const { connection } = openConversation({
      entries: [
        userEntry('u1', 'go'),
        { id: 'r1', at: AT, type: 'retry', roleName: 'CEO', errorMessage: 'Service unavailable', attempt: 1, timeout: { expiresAt: Date.now() + 60_000, durationMs: 60_000 }, closed: false },
      ],
    });
    act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'running' }));

    expect(screen.getByText('Service unavailable')).toBeInTheDocument();
    expect(screen.queryByText('CEO is thinking…')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry now' }));
    await user.click(screen.getByRole('button', { name: 'Stop retrying' }));

    expect(connection.sent).toContainEqual({ type: 'retry.now', conversationId: 'c1' });
    expect(connection.sent).toContainEqual({ type: 'retry.stop', conversationId: 'c1' });
  });

  it('should render a question the server closed in its closed form', () => {
    openConversation({
      entries: [
        { id: 'q1', at: AT, type: 'question', askerRole: 'CEO', askerRoleName: 'CEO', text: 'Open?', options: ['A'], number: 1, total: 1, closed: true },
        { id: 'n1', at: AT, type: 'notice', level: 'info', text: 'Answers sent to CEO.' },
      ],
    });
    expect(screen.getByText('Open?')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument();
  });

  it('should show the context the agent wrote, its project and why the answer matters', () => {
    openConversation({
      entries: [
        {
          id: 'q1', at: AT, type: 'question', askerRole: 'DEVELOPER', askerRoleName: 'Developer', projectName: 'api', message: 'Found two auth flows',
          text: 'Which one?', rationale: 'It changes the login route', options: ['A'], number: 1, total: 1, closed: false,
        },
      ],
    });
    expect(screen.getByText('Found two auth flows')).toBeInTheDocument();
    expect(document.body).toHaveTextContent('Developer · api asks');
    expect(document.body).toHaveTextContent('Why it matters: It changes the login route');
  });

  it('should render a question without options', () => {
    openConversation({
      entries: [{ id: 'q1', at: AT, type: 'question', askerRole: 'CEO', askerRoleName: 'CEO', text: 'Open?', options: [], number: 1, total: 1, closed: false }],
    });
    expect(screen.queryByText(/Question 1 of/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Your answer')).toBeEnabled();
  });

  describe('composer', () => {
    it('should send on Enter and keep a newline on Shift+Enter', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation();
      const box = screen.getByLabelText('Message');

      await user.type(box, 'line one{Shift>}{Enter}{/Shift}line two');
      expect(box).toHaveValue('line one\nline two');
      await user.keyboard('{Enter}');

      expect(connection.sent).toContainEqual({ type: 'message.send', conversationId: 'c1', text: 'line one\nline two' });
      expect(box).toHaveValue('');
    });

    it('should not send blank text or while composing', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation();
      const box = screen.getByLabelText('Message');

      await user.type(box, '   {Enter}');
      fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
      expect(connection.sent.some(command => command.type === 'message.send')).toBe(false);
    });

    it('should send with the button', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation();
      await user.type(screen.getByLabelText('Message'), 'go');
      await user.click(screen.getByRole('button', { name: 'Send' }));
      expect(connection.sent).toContainEqual({ type: 'message.send', conversationId: 'c1', text: 'go' });
    });

    it('should be disabled while the connection is not open', () => {
      const { connection } = openConversation();
      act(() => connection.emitStatus('closed'));
      expect(screen.getByLabelText('Message')).toBeDisabled();
    });

    it('should be disabled while the conversation is not configured and open the settings sheet', () => {
      openConversation({ configured: false });
      expect(screen.getByLabelText('Message')).toBeDisabled();
      expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
    });

    it('should show Stop while running or queued, keep the composer enabled and cancel the turn', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation();
      expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();

      act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'queued' }));
      expect(screen.getByLabelText('Message')).toBeEnabled();
      await user.click(screen.getByRole('button', { name: 'Stop' }));
      expect(connection.sent).toContainEqual({ type: 'turn.cancel', conversationId: 'c1' });
    });
  });

  describe('draft', () => {
    const emitDraft = (connection: ReturnType<typeof openConversation>['connection'], text: string) =>
      act(() => connection.emitEvent({ type: 'conversation.draft', conversationId: 'c1', text }));

    it('should show the response as it is written, then give way to the one that is delivered', () => {
      const { connection } = openConversation({ entries: [userEntry('u1', 'question')] });
      act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'running' }));

      emitDraft(connection, 'The answer is');
      emitDraft(connection, 'The answer is **42**');
      expect(screen.getByText('42')).toBeInTheDocument();
      expect(screen.getAllByText(/The answer is/)).toHaveLength(1);

      emitDraft(connection, '');
      act(() => connection.emitEvent({
        type: 'conversation.entry',
        conversationId: 'c1',
        entry: { id: 'r1', at: AT, type: 'agent_response', status: 'completed', response: 'The answer is 42.' },
        position: 1,
      }));
      expect(screen.getAllByText(/The answer is/)).toHaveLength(1);
      expect(screen.getByText('The answer is 42.')).toBeInTheDocument();
    });

    it('should show the draft a reopened conversation was in the middle of', () => {
      const { connection } = renderApp('/c/c1');
      act(() => connection.emitEvent({
        type: 'conversation.history', conversationId: 'c1', entries: [], start: 0, state: 'running', draft: 'Half way',
      }));

      expect(screen.getByText('Half way')).toBeInTheDocument();
    });

    it('should stop calling the steps "Working…" once the response is being written', () => {
      const { connection } = openConversation({ entries: [{ id: 'x1', at: AT, type: 'tool', role: 'CEO', title: 'Read', status: 'completed' }] });
      act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'running' }));
      expect(screen.getByRole('button', { name: /Reading files….*\(1 step\)/ })).toBeInTheDocument();

      emitDraft(connection, 'Writing');

      expect(screen.getByRole('button', { name: /Show details.*\(1 step\)/ })).toBeInTheDocument();
    });

    it('should show the agents at work as soon as the turn runs, before any step', () => {
      const { connection } = openConversation({ entries: [{ id: 'u1', at: AT, type: 'user_message', text: 'Hi' }] });
      expect(screen.queryByRole('status', { name: '' })).not.toBeInTheDocument();

      act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'running' }));
      expect(screen.getByRole('status')).toHaveTextContent('CEO is thinking…');

      emitDraft(connection, 'Writing');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('should keep showing the agents at work after a message steered into the running turn', () => {
      const { connection } = openConversation({ entries: [{ id: 'u1', at: AT, type: 'user_message', text: 'Hi' }] });
      act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'running' }));
      act(() => connection.emitEvent({ type: 'conversation.entry', conversationId: 'c1', entry: { id: 'u2', at: AT, type: 'user_message', text: 'Also this', delivery: 'steered' }, position: 1 }));

      expect(screen.getByRole('status')).toHaveTextContent('CEO is thinking…');
    });

    it('should hide the agents at work on the response that ends the turn, and show them again for the turn that follows', () => {
      const { connection } = openConversation({ entries: [{ id: 'u1', at: AT, type: 'user_message', text: 'Hi' }] });
      act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'running' }));
      act(() => connection.emitEvent({ type: 'conversation.entry', conversationId: 'c1', entry: { id: 'r1', at: AT, type: 'agent_response', status: 'completed', response: 'Done.' }, position: 1 }));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();

      act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'queued' }));

      expect(screen.getByRole('status')).toHaveTextContent('CEO is thinking…');
    });

    it('should not show the agents at work while a question waits for the user', () => {
      const { connection } = openConversation({
        entries: [{ id: 'q1', at: AT, type: 'question', askerRole: 'CEO', askerRoleName: 'CEO', text: 'Which?', options: ['A'], number: 1, total: 1, closed: false }],
      });

      act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state: 'running' }));

      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  });

  describe('prompt history', () => {
    it('should recall a previous prompt with ArrowUp and clear the navigation after sending', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation();
      const field = screen.getByLabelText('Message');

      await user.click(field);
      await user.keyboard('{ArrowUp}');
      const request = connection.sent.find(command => command.type === 'prompts.history');
      await act(async () => connection.emitEvent({ type: 'prompts.list', requestId: request?.type === 'prompts.history' ? request.requestId : '', prompts: ['again please'] }));

      expect(field).toHaveValue('again please');
      expect(screen.getByText('History 1/1')).toBeInTheDocument();

      await user.keyboard('{Enter}');

      expect(connection.sent).toContainEqual({ type: 'message.send', conversationId: 'c1', text: 'again please' });
      expect(field).toHaveValue('');
      expect(screen.queryByText('History 1/1')).not.toBeInTheDocument();
    });
  });

  describe('file mentions', () => {
    it('should insert the chosen path with Enter instead of sending the message', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation();
      const field = screen.getByLabelText('Message');

      await user.click(field);
      await user.keyboard('read @');
      const search = connection.sent.findLast(command => command.type === 'files.search');
      await act(async () => connection.emitEvent({
        type: 'files.results',
        requestId: search?.type === 'files.search' ? search.requestId : '',
        items: [{ path: 'app/main.ts', kind: 'file', matches: [0] }],
        walking: false,
      }));

      expect(screen.getByRole('listbox', { name: 'Files' })).toBeInTheDocument();
      await user.keyboard('{Enter}');

      expect(field).toHaveValue('read @app/main.ts ');
      expect(connection.sent.some(command => command.type === 'message.send')).toBe(false);
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  describe('attachments', () => {
    const stored = { path: '.arc-uploads/c1/shot.png', name: 'shot.png' };

    /** Plays the server's side of one upload of a small file. */
    async function completeUpload(connection: ReturnType<typeof openConversation>['connection']) {
      const start = await waitFor(() => {
        const command = connection.sent.find(sent => sent.type === 'upload.start');
        expect(command).toBeDefined();
        return command as Extract<typeof connection.sent[number], { type: 'upload.start' }>;
      });
      act(() => connection.emitEvent({ type: 'upload.ready', uploadId: start.uploadId }));
      await waitFor(() => expect(connection.sent.some(sent => sent.type === 'upload.chunk')).toBe(true));
      act(() => connection.emitEvent({ type: 'upload.ack', uploadId: start.uploadId, index: 0 }));
      await waitFor(() => expect(connection.sent.some(sent => sent.type === 'upload.finish')).toBe(true));
      await act(async () => {
        connection.emitEvent({ type: 'upload.done', uploadId: start.uploadId, attachment: stored });
      });
    }

    const attach = (file: File) => fireEvent.change(screen.getByLabelText('Attach files'), { target: { files: [file] } });

    it('should upload a picked file and send it with the message, with or without text', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation();

      attach(new File(['png'], 'shot.png'));
      expect(await screen.findByLabelText('Uploading')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();

      await completeUpload(connection);
      expect(await screen.findByRole('button', { name: 'Remove shot.png' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Send' }));

      expect(connection.sent).toContainEqual({ type: 'message.send', conversationId: 'c1', text: '', attachments: [stored] });
      expect(screen.queryByRole('list', { name: 'Attachments' })).not.toBeInTheDocument();
    });

    describe('voice recording', () => {
      class RecorderStub {
        static isTypeSupported = () => true;
        state = 'inactive';
        mimeType = 'audio/webm';
        ondataavailable: ((event: { data: Blob }) => void) | null = null;
        onstop: (() => void) | null = null;
        start() {
          this.state = 'recording';
        }

        stop() {
          this.state = 'inactive';
          this.ondataavailable?.({ data: new Blob(['voice']) });
          this.onstop?.();
        }
      }

      let media: FakeMediaDevices;

      /** Opens a conversation on a host whose speech recognition is ready, so the microphone records. */
      const openWithSpeech = (host?: AppHost) => {
        const harness = openConversation({ host });
        act(() => harness.connection.emitEvent({
          type: 'speech.status',
          setup: { state: 'ready' },
          model: 'small',
          models: [],
          device: null,
          unusableGpu: null,
          platform: 'linux',
        }));
        return harness;
      };

      beforeEach(() => {
        rs.stubGlobal('MediaRecorder', RecorderStub);
        media = new FakeMediaDevices();
        media.devices = [audioInput('a', 'Headset'), audioInput('b', 'Desk mic')];
        media.install();
        localStorage.clear();
      });

      afterEach(() => {
        Reflect.deleteProperty(globalThis, 'MediaRecorder');
        FakeMediaDevices.uninstall();
        rs.restoreAllMocks();
      });

      it('should attach the recording to the message without sending it', async () => {
        const user = userEvent.setup();
        const { connection } = openWithSpeech();

        await user.click(screen.getByRole('button', { name: 'Record audio' }));
        expect(await screen.findByRole('status', { name: 'Recording' })).toHaveTextContent('0:00');
        expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Attach' })).toBeDisabled();

        await user.click(screen.getByRole('button', { name: 'Attach recording' }));
        await completeUpload(connection);

        expect(await screen.findByRole('button', { name: /^Remove recording-.*\.webm$/ })).toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument();
        expect(connection.sent.some(sent => sent.type === 'message.send')).toBe(false);
      });

      it('should discard the recording', async () => {
        const user = userEvent.setup();
        const { connection } = openWithSpeech();

        await user.click(screen.getByRole('button', { name: 'Record audio' }));
        await user.click(await screen.findByRole('button', { name: 'Discard recording' }));

        expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument();
        expect(screen.queryByRole('list', { name: 'Attachments' })).not.toBeInTheDocument();
        expect(connection.sent.some(sent => sent.type === 'upload.start')).toBe(false);
      });

      it('should list the microphones with the selected one marked and record with the chosen one', async () => {
        const user = userEvent.setup();
        openWithSpeech();

        await user.click(screen.getByRole('button', { name: 'Choose microphone' }));
        expect(await screen.findByRole('menuitemradio', { name: 'System default' })).toBeChecked();
        await user.click(await screen.findByRole('menuitemradio', { name: 'Desk mic' }));
        await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());

        await user.click(screen.getByRole('button', { name: 'Choose microphone' }));
        expect(await screen.findByRole('menuitemradio', { name: 'Desk mic' })).toBeChecked();
        await user.keyboard('{Escape}');
        await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());

        await user.click(screen.getByRole('button', { name: 'Record audio' }));
        await screen.findByRole('status', { name: 'Recording' });
        expect(media.getUserMedia).toHaveBeenLastCalledWith({ audio: { deviceId: { ideal: 'b' } } });
      });

      it('should record with the remembered microphone without listing the devices', async () => {
        const read = Storage.prototype.getItem;
        rs.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
          return key === 'arc.microphone' ? 'b' : read.call(this, key);
        });
        const user = userEvent.setup();
        openWithSpeech();

        await user.click(screen.getByRole('button', { name: 'Record audio' }));
        await screen.findByRole('status', { name: 'Recording' });

        expect(media.getUserMedia).toHaveBeenLastCalledWith({ audio: { deviceId: { ideal: 'b' } } });
        expect(media.enumerateDevices).not.toHaveBeenCalled();
      });

      it('should show why the recording could not start', async () => {
        const user = userEvent.setup();
        media.getUserMedia.mockRejectedValue(new DOMException('no', 'NotFoundError'));
        openWithSpeech();

        await user.click(screen.getByRole('button', { name: 'Record audio' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('The selected microphone is not available');
      });

      it('should say how to allow a microphone the browser blocks, without recording', async () => {
        const user = userEvent.setup();
        const microphone = new FakeMicrophone();
        microphone.state = { state: 'blocked', place: 'browser' };
        openWithSpeech(browserHost({ microphone }));

        await user.click(screen.getByRole('button', { name: 'Record audio' }));

        const dialog = await screen.findByRole('dialog', { name: 'The microphone is blocked' });
        expect(within(dialog).getByText(/This browser does not let the page use the microphone/)).toBeInTheDocument();
        expect(media.getUserMedia).not.toHaveBeenCalled();
        await user.keyboard('{Escape}');
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

        for (const which of ['footer', 'corner'] as const) {
          await user.click(screen.getByRole('button', { name: 'Record audio' }));
          const [footer, corner] = within(await screen.findByRole('dialog')).getAllByRole('button', { name: 'Close' });
          await user.click(which === 'footer' ? footer! : corner!);
          await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        }
      });

      it('should say where macOS allows the app the microphone, and open those settings', async () => {
        const user = userEvent.setup();
        const api = fakeDesktopApi({ system: 'macos' });
        api.microphoneState = 'denied';
        openWithSpeech(desktopHost(api));

        await user.click(screen.getByRole('button', { name: 'Record audio' }));

        const dialog = await screen.findByRole('dialog', { name: 'The microphone is blocked' });
        expect(within(dialog).getByText(/System Settings › Privacy & Security › Microphone, turn on ARC/)).toBeInTheDocument();
        await user.click(within(dialog).getByRole('button', { name: 'Open settings' }));
        expect(api.microphoneSettingsOpened).toBe(1);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(media.getUserMedia).not.toHaveBeenCalled();
      });

      it('should start one recording when the microphone is tapped again while its permission is read', async () => {
        const pending: ((permission: MicrophonePermission) => void)[] = [];
        const answer = (permission: MicrophonePermission) => pending.splice(0).forEach(resolve => resolve(permission));
        const microphone = new FakeMicrophone();
        microphone.permission = () => new Promise((resolve) => {
          pending.push(resolve);
        });
        openWithSpeech(browserHost({ microphone }));
        const button = screen.getByRole('button', { name: 'Record audio' });

        fireEvent.click(button);
        fireEvent.click(button);
        await waitFor(() => expect(button).toBeDisabled());
        act(() => answer({ state: 'ready', refusal: { state: 'blocked', place: 'browser' } }));

        await screen.findByRole('status', { name: 'Recording' });
        expect(media.getUserMedia).toHaveBeenCalledTimes(1);
      });

      it('should say where Windows allows desktop apps the microphone once the recording is refused', async () => {
        const user = userEvent.setup();
        const api = fakeDesktopApi({ system: 'windows' });
        media.getUserMedia.mockImplementation(() => {
          api.microphoneState = 'denied';
          return Promise.reject(new DOMException('no', 'NotAllowedError'));
        });
        openWithSpeech(desktopHost(api));

        await user.click(screen.getByRole('button', { name: 'Record audio' }));

        const dialog = await screen.findByRole('dialog', { name: 'The microphone is blocked' });
        expect(within(dialog).getByText(/let desktop apps access the microphone/)).toBeInTheDocument();
      });

      it('should say how to allow a microphone the browser refused when the recording starts', async () => {
        const user = userEvent.setup();
        media.getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
        openWithSpeech();

        await user.click(screen.getByRole('button', { name: 'Record audio' }));

        const dialog = await screen.findByRole('dialog', { name: 'The microphone is blocked' });
        expect(within(dialog).getByText(/the icon next to the address; on an iPhone, Settings › Apps › Safari › Microphone/)).toBeInTheDocument();
        expect(within(dialog).queryByRole('button', { name: 'Open settings' })).not.toBeInTheDocument();
        expect(screen.queryByRole('status', { name: 'Recording' })).not.toBeInTheDocument();
      });
    });

    it('should open the file picker from the attach button', async () => {
      const user = userEvent.setup();
      openConversation();
      const click = rs.spyOn(screen.getByLabelText('Attach files'), 'click');

      await user.click(screen.getByRole('button', { name: 'Attach' }));

      expect(click).toHaveBeenCalledOnce();
    });

    it('should attach dropped files and show the drop hint while dragging', () => {
      const { connection } = openConversation();
      const zone = screen.getByLabelText('Message').closest('div[class*="flex-col"]') as HTMLElement;

      fireEvent.dragEnter(zone, { dataTransfer: { types: ['Files'], files: [] } });
      expect(screen.getByText('Drop files to attach them')).toBeInTheDocument();
      fireEvent.drop(zone, { dataTransfer: { types: ['Files'], files: [new File(['x'], 'dropped.txt')] } });

      expect(screen.queryByText('Drop files to attach them')).not.toBeInTheDocument();
      expect(connection.sent).toContainEqual(expect.objectContaining({ type: 'upload.start', name: 'dropped.txt' }));
    });

    it('should not accept drops while the composer is disabled', () => {
      const { connection } = openConversation({ configured: false });
      const zone = screen.getByLabelText('Message').closest('div[class*="flex-col"]') as HTMLElement;

      fireEvent.drop(zone, { dataTransfer: { types: ['Files'], files: [new File(['x'], 'dropped.txt')] } });

      expect(connection.sent.some(sent => sent.type === 'upload.start')).toBe(false);
    });

    it('should attach an image pasted into the field', () => {
      const { connection } = openConversation();

      fireEvent.paste(screen.getByLabelText('Message'), { clipboardData: { files: [new File(['x'], 'image.png')] } });

      expect(connection.sent).toContainEqual(expect.objectContaining({ type: 'upload.start', name: 'image.png' }));
    });

    it('should let a failed file be removed and keep sending blocked only while uploading', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation();
      attach(new File(['x'], 'broken.bin'));
      const start = await waitFor(() => connection.sent.find(sent => sent.type === 'upload.start') as { uploadId: string });

      act(() => connection.emitEvent({ type: 'upload.failed', uploadId: start.uploadId, reason: 'File is too large' }));
      await user.click(await screen.findByRole('button', { name: 'Remove broken.bin' }));

      expect(screen.queryByRole('list', { name: 'Attachments' })).not.toBeInTheDocument();
    });

    it('should show the attachments of a user message as read-only chips', () => {
      openConversation({
        entries: [{ id: 'u1', at: AT, type: 'user_message', text: 'look', attachments: [stored] }],
      });

      const chips = screen.getByRole('list', { name: 'Attachments' });
      expect(within(chips).getByText('shot.png')).toBeInTheDocument();
      expect(within(chips).queryByRole('button')).not.toBeInTheDocument();
      expect(screen.getByText('look')).toBeInTheDocument();
    });

    it('should show a user message that has only attachments without an empty text block', () => {
      openConversation({
        entries: [{ id: 'u1', at: AT, type: 'user_message', text: '', attachments: [stored] }],
      });

      expect(screen.getByText('shot.png')).toBeInTheDocument();
      expect(document.querySelector('p.whitespace-pre-wrap')).toBeNull();
    });
  });
});
