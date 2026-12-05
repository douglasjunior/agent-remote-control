import { Inject, Injectable, Logger } from '@nestjs/common';

import { IWorkspaceUploadPort } from '../../workspace/ports/workspace-upload.port.js';
import { IConversationStorePort } from '../ports/conversation-store.port.js';
import { WebDraftOwnersService } from '../services/web-draft-owners.service.js';
import { uploadDirectory } from '../utils/upload-path.util.js';


/**
 * Deletes a flagged draft with its uploads. A conversation that has a message, settings, a session or a board is never
 * touched, and a draft made by another connection is left to its creator.
 */
@Injectable()
export class DiscardDraftConversationUseCase {
  private readonly logger = new Logger(DiscardDraftConversationUseCase.name);

  constructor(
    @Inject(IConversationStorePort) private readonly store: IConversationStorePort,
    @Inject(IWorkspaceUploadPort) private readonly uploads: IWorkspaceUploadPort,
    private readonly draftOwners: WebDraftOwnersService,
  ) {}

  /** Discards the draft for the connection that created it. */
  async execute(conversationId: string, connectionId: string): Promise<void> {
    if (this.draftOwners.take(conversationId, connectionId)) {
      await this.discard(conversationId);
    }
  }

  /** Discards the draft whoever created it, for the sweep. */
  async discard(conversationId: string): Promise<void> {
    if (!await this.store.deleteDraft(conversationId)) {
      return;
    }
    try {
      await this.uploads.removeDirectory(uploadDirectory(conversationId));
    } catch (error) {
      this.logger.warn(`draft_uploads_not_removed: ${conversationId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
