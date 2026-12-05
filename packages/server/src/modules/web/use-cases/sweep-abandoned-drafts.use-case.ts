import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';

import { IConversationStorePort } from '../ports/conversation-store.port.js';

import { DiscardDraftConversationUseCase } from './discard-draft-conversation.use-case.js';


const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** At start, deletes the drafts older than a day: a page closed or reloaded before the first message leaves no one to discard its draft. */
@Injectable()
export class SweepAbandonedDraftsUseCase implements OnModuleInit {
  private readonly logger = new Logger(SweepAbandonedDraftsUseCase.name);

  constructor(
    @Inject(IConversationStorePort) private readonly store: IConversationStorePort,
    private readonly discardDraft: DiscardDraftConversationUseCase,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      const drafts = await this.store.draftsCreatedBefore(new Date(Date.now() - DRAFT_MAX_AGE_MS).toISOString());
      for (const id of drafts) {
        await this.discardDraft.execute(id);
      }
    } catch (error) {
      this.logger.warn(`draft_sweep_failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
