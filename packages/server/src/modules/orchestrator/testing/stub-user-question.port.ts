import type { QuestionTimedOut } from '../models/question-event.model.js';
import type { QuestionAnswerInput, QuestionPrompt, QuestionSubmission } from '../models/user-question.model.js';
import type { IUserQuestionPort } from '../ports/user-question.port.js';


export class StubUserQuestionPort implements IUserQuestionPort {
  /** The questions of the round waiting for the user; when any, the conversation has a pending question. */
  prompts: readonly QuestionPrompt[] = [];
  /** Forces `hasPendingQuestions` without a prompt. */
  pending?: boolean;
  /** What answering returns; `undefined` behaves as "no question waiting". */
  submission?: QuestionSubmission;

  readonly pendingLookups: string[] = [];
  readonly answers: { conversationId: string; answer: QuestionAnswerInput; number?: number }[] = [];

  hasPendingQuestions(conversationId: string): boolean {
    this.pendingLookups.push(conversationId);
    return this.pending ?? this.prompts.length > 0;
  }

  openQuestions(): readonly QuestionPrompt[] {
    return this.prompts;
  }

  answerQuestion(conversationId: string, answer: QuestionAnswerInput, number?: number): QuestionSubmission | undefined {
    this.answers.push({ conversationId, answer, ...(number !== undefined && { number }) });
    return this.submission;
  }

  readonly restoredTimeoutListeners = new Set<(conversationId: string, timedOut: QuestionTimedOut) => void>();

  onRestoredTimedOut(listener: (conversationId: string, timedOut: QuestionTimedOut) => void): () => void {
    this.restoredTimeoutListeners.add(listener);
    return () => this.restoredTimeoutListeners.delete(listener);
  }
}
