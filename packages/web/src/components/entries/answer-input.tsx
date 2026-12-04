import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { usePromptInput, type PromptInputState } from '../prompt-input/use-prompt-input.js';

import type { QuestionAnswer } from './question-card.js';


interface AnswerInputValue {
  readonly input: PromptInputState;
  readonly submitting: boolean;
  readonly markSubmitting: () => void;
}

const AnswerInputContext = createContext<AnswerInputValue | null>(null);

const UNIDENTIFIED_QUESTION = Symbol('unidentified-question');

/**
 * Holds what is being written to the open question above the feed, which unmounts the card when it scrolls away. Only
 * the card reads it, so typing does not render the rest of the feed.
 */
export function AnswerInputProvider({ conversationId, questionId, onAnswer, children }: {
  readonly conversationId: string;
  readonly questionId: string | undefined;
  readonly onAnswer: (questionId: string | undefined, answer: QuestionAnswer) => void;
  readonly children: ReactNode;
}) {
  const { connection } = useConnection();
  const currentKey = questionId ?? UNIDENTIFIED_QUESTION;
  const [submittedKey, setSubmittedKey] = useState<string | typeof UNIDENTIFIED_QUESTION | null>(null);
  const submitting = submittedKey === currentKey;
  const input = usePromptInput({
    conversationId,
    disabled: submitting,
    onSubmit: (text, attachments) => {
      setSubmittedKey(currentKey);
      onAnswer(questionId, { kind: 'text', text, ...(attachments.length > 0 && { attachments: [...attachments] }) });
    },
  });
  const writtenFor = useRef(questionId);

  useEffect(() => {
    if (writtenFor.current !== questionId) {
      writtenFor.current = questionId;
      input.reset();
    }
  });

  useEffect(() => connection.onStatus((next) => {
    if (next !== 'open') {
      setSubmittedKey(null);
    }
  }), [connection]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'question.rejected' && event.questionId === questionId) {
      setSubmittedKey(null);
    }
  }), [connection, questionId]);

  const markSubmitting = useCallback(() => setSubmittedKey(currentKey), [currentKey]);

  return <AnswerInputContext value={{ input, submitting, markSubmitting }}>{children}</AnswerInputContext>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAnswerInput(): PromptInputState {
  const value = use(AnswerInputContext);
  if (!value) {
    throw new Error('useAnswerInput needs an AnswerInputProvider');
  }
  return value.input;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useQuestionSubmitting(): { readonly submitting: boolean; readonly markSubmitting: () => void } {
  const value = use(AnswerInputContext);
  if (!value) {
    throw new Error('useQuestionSubmitting needs an AnswerInputProvider');
  }
  return { submitting: value.submitting, markSubmitting: value.markSubmitting };
}
