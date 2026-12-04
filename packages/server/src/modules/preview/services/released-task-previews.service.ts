import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { ITaskFoldersChangeNotifierPort } from '../../workspace/ports/task-folders-change-notifier.port.js';
import { ITaskFoldersPort } from '../../workspace/ports/task-folders.port.js';

import { PreviewSessionsService } from './preview-sessions.service.js';


/** Stops the previews of a task folder when it is released, so no dev server or build keeps running in a folder that is gone. */
@Injectable()
export class ReleasedTaskPreviewsService implements OnModuleInit, OnModuleDestroy {
  private unsubscribe: (() => void) | undefined;

  constructor(
    @Inject(ITaskFoldersChangeNotifierPort) private readonly changes: ITaskFoldersChangeNotifierPort,
    @Inject(ITaskFoldersPort) private readonly taskFolders: ITaskFoldersPort,
    private readonly sessions: PreviewSessionsService,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.changes.onChange(async ({ conversationId, taskId, change }) => {
      if (change === 'released') {
        const folder = this.taskFolders.resolvePath(conversationId, taskId);
        await Promise.all((['dev', 'bundled'] as const).map(mode => this.sessions.stop(folder, '', mode, undefined, 'released')));
      }
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }
}
