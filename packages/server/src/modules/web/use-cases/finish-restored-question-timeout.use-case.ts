import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IUserQuestionPort } from '../../orchestrator/ports/user-question.port.js';
import { WebConversationTurnsService } from '../services/web-conversation-turns.service.js';

import { ResumeConversationWorkUseCase } from './resume-conversation-work.use-case.js';


/**
 * A round restored after a restart that nobody answered in time: its cards show what was assumed, and the agent
 * receives the answers like it would have from the user.
 */
@Injectable()
export class FinishRestoredQuestionTimeoutUseCase implements OnModuleInit, OnModuleDestroy {
  private unsubscribe: (() => void) | undefined;

  constructor(
    @Inject(IUserQuestionPort) private readonly userQuestions: IUserQuestionPort,
    private readonly turns: WebConversationTurnsService,
    private readonly resumeWork: ResumeConversationWorkUseCase,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.userQuestions.onRestoredTimedOut(async (conversationId, timedOut) => {
      await this.turns.publishTimedOutRound(conversationId, timedOut);
      void this.resumeWork.deliverAnswers(conversationId, timedOut.restoredWork!);
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }
}
