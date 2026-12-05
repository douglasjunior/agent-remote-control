import { Injectable } from '@nestjs/common';

import { PreviewTargetService } from '../services/preview-target.service.js';


/** The tasks of a conversation that have a folder, which a preview can show. */
@Injectable()
export class ListPreviewTasksUseCase {
  constructor(private readonly targets: PreviewTargetService) {}

  execute(conversationId: string): Promise<readonly string[]> {
    return this.targets.previewableTasks(conversationId);
  }
}
