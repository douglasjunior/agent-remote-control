import { createContext, use, useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { usePromptInput, type PromptInputState } from '../prompt-input/use-prompt-input.js';

import type { QuestionAnswer } from './question-card.js';


interface AnswerInputValue {
  readonly input: PromptInputState;
  readonly submitting: boolean;
  readonly markSubmitting: () => void;
}

type OnAnswer = (questionId: string | undefined, answer: QuestionAnswer) => void;

/** The inputs of the open questions, read by their cards without rendering anything else. */
class AnswerInputStore {
  private readonly values = new Map<string, AnswerInputValue>();
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get(questionId: string): AnswerInputValue | undefined {
    return this.values.get(questionId);
  }

  set(questionId: string, value: AnswerInputValue): void {
    this.values.set(questionId, value);
    this.listeners.forEach(listener => listener());
  }

  delete(questionId: string): void {
    this.values.delete(questionId);
    this.listeners.forEach(listener => listener());
  }
}

const AnswerInputContext = createContext<AnswerInputStore | null>(null);

/** What is being written to one open question, kept outside the card that shows it. */
function QuestionInputHolder({ store, conversationId, questionId, onAnswer }: {
  readonly store: AnswerInputStore;
  readonly conversationId: string;
  readonly questionId: string;
  readonly onAnswer: OnAnswer;
}) {
  const { connection } = useConnection();
  const [submitting, setSubmitting] = useState(false);
  const input = usePromptInput({
    conversationId,
    disabled: submitting,
    onSubmit: (text, attachments) => {
      setSubmitting(true);
      onAnswer(questionId, { kind: 'text', text, ...(attachments.length > 0 && { attachments: [...attachments] }) });
    },
  });
  const markSubmitting = useCallback(() => setSubmitting(true), []);

  useLayoutEffect(() => store.set(questionId, { input, submitting, markSubmitting }));
  useEffect(() => () => store.delete(questionId), [store, questionId]);

  useEffect(() => connection.onStatus((next) => {
    if (next !== 'open') {
      setSubmitting(false);
    }
  }), [connection]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'question.rejected' && event.questionId === questionId) {
      setSubmitting(false);
    }
  }), [connection, questionId]);

  return null;
}

/**
 * Holds what is being written to each open question above the feed, which unmounts a card when it scrolls away. Only
 * the cards read it, so typing does not render the rest of the feed.
 */
export function AnswerInputProvider({ conversationId, questionIds, onAnswer, children }: {
  readonly conversationId: string;
  readonly questionIds: readonly string[];
  readonly onAnswer: OnAnswer;
  readonly children: ReactNode;
}) {
  const [store] = useState(() => new AnswerInputStore());
  return (
    <AnswerInputContext value={store}>
      {children}
      {questionIds.map(questionId => (
        <QuestionInputHolder key={questionId} store={store} conversationId={conversationId} questionId={questionId} onAnswer={onAnswer} />
      ))}
    </AnswerInputContext>
  );
}

/** The input of an open question; `undefined` once the question is closed. */
// eslint-disable-next-line react-refresh/only-export-components
export function useQuestionInput(questionId: string): AnswerInputValue | undefined {
  const store = use(AnswerInputContext);
  if (!store) {
    throw new Error('useQuestionInput needs an AnswerInputProvider');
  }
  return useSyncExternalStore(store.subscribe, () => store.get(questionId));
}
