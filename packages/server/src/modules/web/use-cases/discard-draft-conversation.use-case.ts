import { Inject, Injectable } from '@nestjs/common';

import { IWorkspaceUploadPort } from '../../workspace/ports/workspace-upload.port.js';
import { IConversationStorePort } from '../ports/conversation-store.port.js';
import { uploadDirectory } from '../utils/upload-path.util.js';


/** Deletes a conversation that has no message yet, with its uploads; a conversation with a message is never touched. */
@Injectable()
export class DiscardDraftConversationUseCase {
  constructor(
    @Inject(IConversationStorePort) private readonly store: IConversationStorePort,
    @Inject(IWorkspaceUploadPort) private readonly uploads: IWorkspaceUploadPort,
  ) {}

  async execute(conversationId: string): Promise<void> {
    if (await this.store.deleteDraft(conversationId)) {
      await this.uploads.removeDirectory(uploadDirectory(conversationId));
    }
  }
}
