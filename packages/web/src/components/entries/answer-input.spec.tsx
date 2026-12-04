import { describe, expect, it, rs } from '@rstest/core';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';
import { PromptInput } from '../prompt-input/prompt-input.js';

import { AnswerInputProvider, useAnswerInput, useQuestionSubmitting } from './answer-input.js';


function Field() {
  return <PromptInput input={useAnswerInput()} layout="inline" label="Your answer" placeholder="" submitLabel="Answer" />;
}

/** Mounts and unmounts the field as the virtualized feed does, and moves on to another question. */
function Harness({ onAnswer, initialQuestionId = 'q1' }: {
  readonly onAnswer: () => void;
  readonly initialQuestionId?: string | null;
}) {
  const [mounted, setMounted] = useState(true);
  const [question, setQuestion] = useState<string | undefined>(initialQuestionId ?? undefined);
  return (
    <AnswerInputProvider conversationId="c1" questionId={question} onAnswer={onAnswer}>
      <button type="button" onClick={() => setMounted(current => !current)}>Toggle</button>
      <button type="button" onClick={() => setQuestion('q2')}>Next question</button>
      {mounted && <Field />}
    </AnswerInputProvider>
  );
}

function setup(initialQuestionId: string | null = 'q1') {
  const onAnswer = rs.fn();
  const connection = new FakeServerConnection();
  render(<ConnectionProvider connection={connection}><Harness onAnswer={onAnswer} initialQuestionId={initialQuestionId} /></ConnectionProvider>);
  return { onAnswer, connection };
}

describe('AnswerInputProvider', () => {
  it('should submit the text as an answer, without attachments when there are none', async () => {
    const { onAnswer } = setup();

    await userEvent.type(screen.getByLabelText('Your answer'), 'my own{Enter}');

    expect(onAnswer).toHaveBeenCalledWith('q1', { kind: 'text', text: 'my own' });
    expect(screen.getByLabelText('Your answer')).toHaveValue('');
    expect(screen.getByLabelText('Your answer')).toBeDisabled();
  });

  it('should still submit when questionId is undefined', async () => {
    const { onAnswer } = setup(null);

    await userEvent.type(screen.getByLabelText('Your answer'), 'my own{Enter}');

    expect(onAnswer).toHaveBeenCalledWith(undefined, { kind: 'text', text: 'my own' });
  });

  it('should re-enable the field when the answer is rejected or the connection leaves open', async () => {
    const { connection } = setup();

    await userEvent.type(screen.getByLabelText('Your answer'), 'first{Enter}');
    expect(screen.getByLabelText('Your answer')).toBeDisabled();

    act(() => connection.emitEvent({ type: 'question.rejected', conversationId: 'c1', questionId: 'q1', message: 'This question was already answered' }));
    expect(screen.getByLabelText('Your answer')).toBeEnabled();

    await userEvent.type(screen.getByLabelText('Your answer'), 'second{Enter}');
    expect(screen.getByLabelText('Your answer')).toBeDisabled();

    act(() => connection.emitStatus('closed'));
    expect(screen.getByLabelText('Your answer')).toBeEnabled();
  });

  it('should keep what was written while the card is off screen', async () => {
    setup();
    await userEvent.type(screen.getByLabelText('Your answer'), 'half an answer');

    await userEvent.click(screen.getByRole('button', { name: 'Toggle' }));
    expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Toggle' }));

    expect(screen.getByLabelText('Your answer')).toHaveValue('half an answer');
  });

  it('should forget what was written when the question changes', async () => {
    setup();
    await userEvent.type(screen.getByLabelText('Your answer'), 'for the first');

    await userEvent.click(screen.getByRole('button', { name: 'Next question' }));

    expect(screen.getByLabelText('Your answer')).toHaveValue('');
  });

  it('should refuse a field outside the provider', () => {
    rs.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => render(<Field />)).toThrow('useAnswerInput needs an AnswerInputProvider');
    function SubmittingReader() {
      return <span>{String(useQuestionSubmitting().submitting)}</span>;
    }
    expect(() => render(<SubmittingReader />)).toThrow('useQuestionSubmitting needs an AnswerInputProvider');
  });
});
