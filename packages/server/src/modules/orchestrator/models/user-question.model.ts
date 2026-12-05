import type { Deadline } from './countdown.model.js';
import type { TurnAttachment } from './turn-attachment.model.js';


export type UserQuestion = {
  readonly text: string;
  readonly rationale?: string;
  readonly options: readonly string[];
  /** 1-based option the agent recommends; assumed when the user does not answer in time. */
  readonly recommendedIndex?: number;
};

export type QuestionAsker = {
  readonly role: string;
  readonly roleName: string;
  readonly projectName: string | null;
  /** The artifact the asking agent holds. */
  readonly artifactId?: string;
};

/**
 * `number` is the 1-based position of the question in its round. `optionNumber` is the 1-based option picked; absent when the user typed their own answer. `timedOut` marks a
 * question the user left unanswered: the recommended option stands in for the answer, and a question without one is
 * answered with nothing (empty `answer`, no `optionNumber`).
 */
export type AnsweredQuestion = {
  readonly question: UserQuestion;
  readonly number: number;
  readonly answer: string;
  readonly optionNumber?: number;
  readonly timedOut?: true;
  readonly attachments?: readonly TurnAttachment[];
};

/** `option` picks the 1-based option of a question that has options; `text` is the user's own answer. */
export type QuestionAnswerInput = (
  | { readonly kind: 'option'; readonly optionIndex: number }
  | { readonly kind: 'text'; readonly text: string }
) & { readonly attachments?: readonly TurnAttachment[] };

/** One question of a round that the user can still answer. Every question of a round is open at once. */
export type QuestionPrompt = {
  readonly asker: QuestionAsker;
  readonly question: UserQuestion;
  readonly number: number;
  readonly total: number;
  /** The asking agent's text around its questions, shown with the first one. */
  readonly message?: string;
  readonly waitingAskers: number;
  /** When the round times out, the same for every question of it; absent when the timeout is disabled. */
  readonly timeout?: Deadline;
};

export type RestoredWorkAnswers = {
  readonly workId: string;
  readonly answers: readonly AnsweredQuestion[];
};

/**
 * What answering one question of a round did: `recorded` while other questions of the round remain open, `answered`
 * when it was the last one, `closed` when that question is not open (answered already, or not in the round).
 */
export type QuestionSubmission =
  | { readonly kind: 'recorded'; readonly answered: AnsweredQuestion; readonly remaining: readonly QuestionPrompt[] }
  | { readonly kind: 'invalid'; readonly prompt: QuestionPrompt }
  | { readonly kind: 'closed' }
  | {
    readonly kind: 'answered';
    readonly asker: QuestionAsker;
    readonly answered: AnsweredQuestion;
    /** The round of the next agent waiting, now open. */
    readonly next?: readonly QuestionPrompt[];
    /** Present on a request restored after a restart: no turn is waiting for these answers, so the channel delivers them. */
    readonly restoredWork?: RestoredWorkAnswers;
  };
