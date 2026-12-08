import { describe, expect, it, rs } from '@rstest/core';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';
import { PromptInput } from '../prompt-input/prompt-input.js';

import { AnswerInputProvider, useQuestionInput } from './answer-input.js';


function Field({ questionId }: { readonly questionId: string }) {
  const answering = useQuestionInput(questionId);
  return answering ? <PromptInput input={answering.input} layout="inline" label={`Answer ${questionId}`} placeholder="" submitLabel="Answer" /> : null;
}

/** Mounts and unmounts the fields as the virtualized feed does, and closes questions as they are answered. */
function Harness({ onAnswer }: { readonly onAnswer: () => void }) {
  const [mounted, setMounted] = useState(true);
  const [open, setOpen] = useState(['q1', 'q2']);
  return (
    <AnswerInputProvider conversationId="c1" questionIds={open} onAnswer={onAnswer}>
      <button type="button" onClick={() => setMounted(current => !current)}>Toggle</button>
      <button type="button" onClick={() => setOpen(['q2'])}>Close first</button>
      {mounted && (
        <>
          <Field questionId="q1" />
          <Field questionId="q2" />
        </>
      )}
    </AnswerInputProvider>
  );
}

function setup() {
  const onAnswer = rs.fn();
  const connection = new FakeServerConnection();
  // The composer lives inside the app's router.
  render(<ConnectionProvider connection={connection}><Harness onAnswer={onAnswer} /></ConnectionProvider>, { wrapper: MemoryRouter });
  return { onAnswer, connection };
}

describe('AnswerInputProvider', () => {
  it('should submit the text as an answer to its own question, without attachments when there are none', async () => {
    const { onAnswer } = setup();

    await userEvent.type(screen.getByLabelText('Answer q2'), 'my own{Enter}');

    expect(onAnswer).toHaveBeenCalledWith('q2', { kind: 'text', text: 'my own' });
    expect(screen.getByLabelText('Answer q2')).toHaveValue('');
    expect(screen.getByLabelText('Answer q2')).toBeDisabled();
    expect(screen.getByLabelText('Answer q1')).toBeEnabled();
  });

  it('should keep what is written to each question apart', async () => {
    setup();

    await userEvent.type(screen.getByLabelText('Answer q1'), 'first');
    await userEvent.type(screen.getByLabelText('Answer q2'), 'second');

    expect(screen.getByLabelText('Answer q1')).toHaveValue('first');
    expect(screen.getByLabelText('Answer q2')).toHaveValue('second');
  });

  it('should re-enable the field when the answer is rejected or the connection leaves open', async () => {
    const { connection } = setup();

    await userEvent.type(screen.getByLabelText('Answer q1'), 'first{Enter}');
    expect(screen.getByLabelText('Answer q1')).toBeDisabled();

    act(() => connection.emitEvent({ type: 'question.rejected', conversationId: 'c1', questionId: 'q2', message: 'Another question' }));
    expect(screen.getByLabelText('Answer q1')).toBeDisabled();

    act(() => connection.emitEvent({ type: 'question.rejected', conversationId: 'c1', questionId: 'q1', message: 'This question was already answered' }));
    expect(screen.getByLabelText('Answer q1')).toBeEnabled();

    await userEvent.type(screen.getByLabelText('Answer q1'), 'second{Enter}');
    expect(screen.getByLabelText('Answer q1')).toBeDisabled();

    act(() => connection.emitStatus('closed'));
    expect(screen.getByLabelText('Answer q1')).toBeEnabled();
  });

  it('should keep what was written while the card is off screen', async () => {
    setup();
    await userEvent.type(screen.getByLabelText('Answer q1'), 'half an answer');

    await userEvent.click(screen.getByRole('button', { name: 'Toggle' }));
    expect(screen.queryByLabelText('Answer q1')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Toggle' }));

    expect(screen.getByLabelText('Answer q1')).toHaveValue('half an answer');
  });

  it('should drop the input of a question that closes and keep the others', async () => {
    setup();
    await userEvent.type(screen.getByLabelText('Answer q2'), 'still writing');

    await userEvent.click(screen.getByRole('button', { name: 'Close first' }));

    expect(screen.queryByLabelText('Answer q1')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Answer q2')).toHaveValue('still writing');
  });

  it('should refuse a reader outside the provider', () => {
    rs.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => render(<Field questionId="q1" />)).toThrow('useQuestionInput needs an AnswerInputProvider');
  });
});
