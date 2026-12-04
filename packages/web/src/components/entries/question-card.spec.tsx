import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';
import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';

import { AnswerInputProvider } from './answer-input.js';
import { QuestionCard } from './question-card.js';


type QuestionEntry = Extract<ConversationEntry, { type: 'question' }>;

const NOW = Date.parse('2026-01-01T12:00:00Z');

const question = (overrides: Partial<QuestionEntry> = {}): QuestionEntry => ({
  id: 'q1',
  at: '2026-01-01T12:00:00.000Z',
  type: 'question',
  askerRole: 'DEVELOPER',
  askerRoleName: 'Developer',
  text: 'Which database?',
  options: ['Postgres', 'SQLite'],
  number: 1,
  total: 1,
  closed: false,
  ...overrides,
});

const renderCard = (
  entry: QuestionEntry,
  { active = true, onAnswer = rs.fn(), connection = new FakeServerConnection() }: {
    active?: boolean;
    onAnswer?: (questionId: string | undefined, answer: unknown) => void;
    connection?: FakeServerConnection;
  } = {},
) => ({
  connection,
  onAnswer,
  ...render(
    <ConnectionProvider connection={connection}>
      <AnswerInputProvider conversationId="c1" questionId={entry.id} onAnswer={onAnswer}>
        <QuestionCard entry={entry} active={active} onAnswer={onAnswer} />
      </AnswerInputProvider>
    </ConnectionProvider>,
  ),
});

describe('QuestionCard countdown', () => {
  beforeEach(() => {
    rs.useFakeTimers();
    rs.setSystemTime(NOW);
  });

  afterEach(() => {
    rs.useRealTimers();
  });

  it('should show no countdown when the question never times out', () => {
    renderCard(question());

    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  });

  it('should count down the time left and say the recommended answer is assumed', () => {
    renderCard(question({ recommendedIndex: 2, timeout: { expiresAt: NOW + 125_000, durationMs: 300_000 } }));

    expect(screen.getByRole('timer')).toHaveTextContent('2:05');
    expect(screen.getByRole('timer')).toHaveTextContent('The recommended answer is assumed');

    act(() => {
      rs.advanceTimersByTime(5_000);
    });

    expect(screen.getByRole('timer')).toHaveTextContent('2:00');
  });

  it('should say the agent carries on without an answer when no option is recommended', () => {
    renderCard(question({ timeout: { expiresAt: NOW + 60_000, durationMs: 60_000 } }));

    expect(screen.getByRole('timer')).toHaveTextContent('The agent carries on without an answer');
  });

  it('should turn urgent in the last seconds and stop at zero', () => {
    renderCard(question({ timeout: { expiresAt: NOW + 31_000, durationMs: 300_000 } }));
    const clock = () => screen.getByRole('timer').querySelector('.font-mono')!;
    expect(clock()).not.toHaveClass('text-destructive');

    act(() => {
      rs.advanceTimersByTime(2_000);
    });
    expect(clock()).toHaveClass('text-destructive');

    act(() => {
      rs.advanceTimersByTime(60_000);
    });
    expect(clock()).toHaveTextContent('0:00');
  });

  it('should mark the recommended option', () => {
    renderCard(question({ recommendedIndex: 2 }));

    expect(screen.getAllByText('Recommended')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /SQLite/ })).toHaveTextContent('Recommended');
  });

  it('should show no countdown on a question that is no longer active', () => {
    renderCard(question({ closed: true, timeout: { expiresAt: NOW + 60_000, durationMs: 60_000 } }), { active: false });

    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  });
});

describe('QuestionCard interaction', () => {
  it('should disable option buttons and the answer field once an option is clicked, and re-enable on disconnect', async () => {
    const user = userEvent.setup();
    const { onAnswer, connection } = renderCard(question());

    await user.click(screen.getByRole('button', { name: /Postgres/ }));

    expect(onAnswer).toHaveBeenCalledWith('q1', { kind: 'option', optionIndex: 1 });
    expect(screen.getByRole('button', { name: /Postgres/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /SQLite/ })).toBeDisabled();
    expect(screen.getByLabelText('Your answer')).toBeDisabled();

    act(() => connection.emitStatus('closed'));

    expect(screen.getByRole('button', { name: /Postgres/ })).toBeEnabled();
    expect(screen.getByLabelText('Your answer')).toBeEnabled();
  });

  it('should disable option buttons while submitting a free-text answer', async () => {
    const user = userEvent.setup();
    const { onAnswer } = renderCard(question());

    await user.type(screen.getByLabelText('Your answer'), 'MySQL{Enter}');

    expect(onAnswer).toHaveBeenCalledWith('q1', { kind: 'text', text: 'MySQL' });
    expect(screen.getByRole('button', { name: /Postgres/ })).toBeDisabled();
    expect(screen.getByLabelText('Your answer')).toBeDisabled();
  });

  it('should show a question.rejected alert, re-enable controls, and ignore rejections for other questions', async () => {
    const user = userEvent.setup();
    const { connection } = renderCard(question());
    await user.click(screen.getByRole('button', { name: /Postgres/ }));

    act(() => connection.emitEvent({ type: 'question.rejected', conversationId: 'c1', questionId: 'q2', message: 'Another question failed' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Postgres/ })).toBeDisabled();

    act(() => connection.emitEvent({ type: 'question.rejected', conversationId: 'c1', questionId: 'q1', message: 'This question was already answered' }));
    expect(screen.getByRole('alert')).toHaveTextContent('This question was already answered');
    expect(screen.getByRole('button', { name: /Postgres/ })).toBeEnabled();
    expect(screen.getByLabelText('Your answer')).toBeEnabled();
  });
});
