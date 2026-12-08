import type { ConversationSummary } from '@agent-remote-control/protocol/conversation';
import { Inject, Injectable } from '@nestjs/common';

import { IConversationStorePort } from '../ports/conversation-store.port.js';
import { WebDraftOwnersService } from '../services/web-draft-owners.service.js';


@Injectable()
export class CreateConversationUseCase {
  constructor(
    @Inject(IConversationStorePort) private readonly store: IConversationStorePort,
    private readonly draftOwners: WebDraftOwnersService,
  ) {}

  /** A `draft` is left out of the lists until its first message is stored, and only `connectionId` may discard it. */
  async execute(connectionId: string, draft = false): Promise<ConversationSummary> {
    const conversation = await this.store.create(draft);
    if (draft) {
      this.draftOwners.claim(conversation.id, connectionId);
    }
    return conversation;
  }
}
