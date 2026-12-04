import { Injectable, Logger } from '@nestjs/common';

import type { ITaskFoldersChangeNotifierPort, TaskFolderChange, TaskFolderChangeListener } from '../ports/task-folders-change-notifier.port.js';


/** A listener that fails is logged, and the others still hear of the change. */
@Injectable()
export class TaskFoldersChangeNotifierService implements ITaskFoldersChangeNotifierPort {
  private readonly logger = new Logger(TaskFoldersChangeNotifierService.name);
  private readonly listeners = new Set<TaskFolderChangeListener>();

  onChange(listener: TaskFolderChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(change: TaskFolderChange): void {
    for (const listener of this.listeners) {
      void Promise.resolve()
        .then(() => listener(change))
        .catch((error: unknown) => this.logger.error(`task_folder_listener_failed: ${error instanceof Error ? error.message : String(error)}`));
    }
  }
}
