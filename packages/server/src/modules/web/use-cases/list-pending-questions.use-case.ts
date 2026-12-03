import type { PendingQuestion } from '@agent-remote-control/protocol/pending-question';
import { Inject, Injectable } from '@nestjs/common';

import { IConversationStorePort } from '../ports/conversation-store.port.js';
import { WebConversationEventsService } from '../services/web-conversation-events.service.js';


/** The questions agents wait on the user for, in every conversation, so a client can gather them in one place. */
@Injectable()
export class ListPendingQuestionsUseCase {
  constructor(
    private readonly events: WebConversationEventsService,
    @Inject(IConversationStorePort) private readonly store: IConversationStorePort,
  ) {}

  /** Oldest first. */
  async execute(): Promise<readonly PendingQuestion[]> {
    const titles = new Map((await this.store.list()).map(({ id, title }) => [id, title]));
    return this.events.pendingQuestions()
      .filter(({ conversationId }) => titles.has(conversationId))
      .map(({ conversationId, entry }) => ({
        conversationId,
        conversationTitle: titles.get(conversationId)!,
        entryId: entry.id,
        askerRoleName: entry.askerRoleName,
        ...entry.projectName && { projectName: entry.projectName },
        text: entry.text,
        askedAt: entry.at,
      }))
      .toSorted((first, second) => first.askedAt.localeCompare(second.askedAt));
  }
}
