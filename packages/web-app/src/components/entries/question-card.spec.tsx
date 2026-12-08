import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';
import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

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
  { onAnswer = rs.fn(), connection = new FakeServerConnection() }: {
    onAnswer?: (questionId: string | undefined, answer: unknown) => void;
    connection?: FakeServerConnection;
  } = {},
) => ({
  connection,
  onAnswer,
  ...render(
    <ConnectionProvider connection={connection}>
      <AnswerInputProvider conversationId="c1" questionIds={entry.closed ? [] : [entry.id]} onAnswer={onAnswer}>
        <QuestionCard entry={entry} onAnswer={onAnswer} />
      </AnswerInputProvider>
    </ConnectionProvider>,
    // The answer field is the app's composer, which lives inside the router.
    { wrapper: MemoryRouter },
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

  it('should show no countdown on a question that is closed', () => {
    renderCard(question({ closed: true, timeout: { expiresAt: NOW + 60_000, durationMs: 60_000 } }));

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

describe('QuestionCard in a round', () => {
  it('should name its place in the round and label its own answer field', () => {
    renderCard(question({ number: 2, total: 4 }));

    expect(screen.getByText('Question 2 of 4')).toBeInTheDocument();
    expect(screen.getByLabelText('Your answer to question 2')).toBeEnabled();
  });

  it('should keep the options of an answered question, marking the option picked', () => {
    renderCard(question({ closed: true, answer: { text: 'SQLite', optionNumber: 2 } }));

    expect(screen.getByRole('button', { name: /SQLite/ })).toHaveTextContent('Your answer');
    expect(screen.getByRole('button', { name: /SQLite/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Postgres/ })).toBeDisabled();
    expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument();
  });

  it('should say the option was assumed when the round timed out', () => {
    renderCard(question({ closed: true, answer: { text: 'Postgres', optionNumber: 1, assumed: true } }));

    expect(screen.getByRole('button', { name: /Postgres/ })).toHaveTextContent('Assumed');
  });

  it('should show the answer the user wrote, with its files', () => {
    renderCard(question({
      closed: true,
      answer: { text: 'MySQL', attachments: [{ name: 'schema.sql', path: '/up/schema.sql' }] },
    }));

    expect(screen.getByText('Your answer:')).toBeInTheDocument();
    expect(screen.getByText(/MySQL/)).toBeInTheDocument();
    expect(screen.getByText('schema.sql')).toBeInTheDocument();
  });

  it('should show an assumed answer apart from the user\'s own, and say when nothing was assumed', () => {
    const { rerender, connection, onAnswer } = renderCard(question({ closed: true, answer: { text: 'MySQL', assumed: true } }));
    expect(screen.getByText('Assumed:')).toBeInTheDocument();

    rerender(
      <ConnectionProvider connection={connection}>
        <AnswerInputProvider conversationId="c1" questionIds={[]} onAnswer={onAnswer}>
          <QuestionCard entry={question({ closed: true, answer: { text: '', assumed: true } })} onAnswer={onAnswer} />
        </AnswerInputProvider>
      </ConnectionProvider>,
    );
    expect(screen.getByText(/No answer in time/)).toBeInTheDocument();
  });

  it('should collapse a question closed without an answer to its text', () => {
    renderCard(question({ closed: true }));

    expect(screen.getByText('Which database?')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Postgres/ })).not.toBeInTheDocument();
  });
});
