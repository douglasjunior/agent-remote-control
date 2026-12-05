import { Injectable } from '@nestjs/common';

import type { QuestionTimedOut } from '../models/question-event.model.js';
import type { QuestionAnswerInput, QuestionPrompt, QuestionSubmission } from '../models/user-question.model.js';
import type { IUserQuestionPort } from '../ports/user-question.port.js';

import { UserQuestionQueueService } from './user-question-queue.service.js';


@Injectable()
export class UserQuestionService implements IUserQuestionPort {
  constructor(private readonly questionQueue: UserQuestionQueueService) {}

  hasPendingQuestions(conversationId: string): boolean {
    return this.questionQueue.hasPending(conversationId);
  }

  openQuestions(conversationId: string): readonly QuestionPrompt[] {
    return this.questionQueue.open(conversationId);
  }

  answerQuestion(conversationId: string, answer: QuestionAnswerInput, number?: number): QuestionSubmission | undefined {
    return this.questionQueue.submit(conversationId, answer, number);
  }

  onRestoredTimedOut(listener: (conversationId: string, timedOut: QuestionTimedOut) => void): () => void {
    return this.questionQueue.onRestoredTimedOut(listener);
  }
}
