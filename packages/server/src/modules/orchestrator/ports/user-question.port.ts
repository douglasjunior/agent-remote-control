import type { QuestionTimedOut } from '../models/question-event.model.js';
import type { QuestionAnswerInput, QuestionPrompt, QuestionSubmission } from '../models/user-question.model.js';


/** The questions agents ask the user. The channel decides how the user reads and answers them. */
export interface IUserQuestionPort {
  hasPendingQuestions(conversationId: string): boolean;
  /** The questions of the round being asked that are not answered yet; empty when nothing waits. */
  openQuestions(conversationId: string): readonly QuestionPrompt[];
  /**
   * Answers the question with that 1-based `number`, or the first open one when it is left out. `undefined` when the
   * conversation has no question waiting.
   */
  answerQuestion(conversationId: string, answer: QuestionAnswerInput, number?: number): QuestionSubmission | undefined;
  /** `listener` hears a round restored after a restart that timed out, with the answers to deliver; the returned function removes it. */
  onRestoredTimedOut(listener: (conversationId: string, timedOut: QuestionTimedOut) => void): () => void;
}

export const IUserQuestionPort = Symbol('IUserQuestionPort');
