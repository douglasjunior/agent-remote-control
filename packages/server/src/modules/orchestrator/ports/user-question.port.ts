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
}

export const IUserQuestionPort = Symbol('IUserQuestionPort');
