import type {
  AnsweredQuestion,
  QuestionAsker,
  QuestionPrompt,
  RestoredWorkAnswers,
} from './user-question.model.js';


/** A round the user left unanswered for `timeoutMs`. `answered` are the questions the timeout answered; `next` is the round that follows, if any. */
export type QuestionTimedOut = {
  readonly asker: QuestionAsker;
  readonly answered: readonly AnsweredQuestion[];
  readonly timeoutMs: number;
  readonly next?: readonly QuestionPrompt[];
  /** Present on a round restored after a restart: no turn is waiting for its answers, so the channel delivers them. */
  readonly restoredWork?: RestoredWorkAnswers;
};

/** What a channel hears about the questions of its turn. */
export type QuestionEvent =
  | { readonly kind: 'asked'; readonly prompts: readonly QuestionPrompt[] }
  | ({ readonly kind: 'timedOut' } & QuestionTimedOut);

/** What the question queue reports about one request. */
export type QuestionListener = {
  /** The round reached the front of the queue on its own, rather than through the previous round's answers. */
  readonly asked: (prompts: readonly QuestionPrompt[]) => void;
  readonly timedOut: (timedOut: QuestionTimedOut) => void;
  /** Only requests whose answers are kept on disk have it: the answers so far, while questions remain. */
  readonly answersChanged?: (answers: readonly AnsweredQuestion[]) => void;
};
