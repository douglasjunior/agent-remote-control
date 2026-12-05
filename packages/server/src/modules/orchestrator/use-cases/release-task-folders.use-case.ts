import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { CLOSED_ARTIFACT_STATUSES } from '../../artifacts/constants/artifact-catalog.constant.js';
import type { ArtifactChangeEvent } from '../../artifacts/models/artifact.model.js';
import { IArtifactsPort } from '../../artifacts/ports/artifacts.port.js';
import { IPreviewReleasePort } from '../../preview/ports/preview-release.port.js';
import { ITaskFoldersPort } from '../../workspace/ports/task-folders.port.js';


/**
 * Releases the task folder of a task once it is done or cancelled, or removed from the board. Uncommitted work keeps a
 * folder in place, which a later change of the task tries again. A task an agent still holds keeps its folder until
 * that agent lets go.
 */
@Injectable()
export class ReleaseTaskFoldersUseCase implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReleaseTaskFoldersUseCase.name);
  private unsubscribe: (() => void) | undefined;
  private releasing: Promise<void> = Promise.resolve();

  constructor(
    @Inject(IArtifactsPort) private readonly artifacts: IArtifactsPort,
    @Inject(ITaskFoldersPort) private readonly taskFolders: ITaskFoldersPort,
    @Inject(IPreviewReleasePort) private readonly previewRelease: IPreviewReleasePort,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.artifacts.onChange((event) => {
      this.releasing = this.releasing.then(() => this.onChange(event));
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  /** Resolves once every release the changes seen so far asked for has ended. */
  settled(): Promise<void> {
    return this.releasing;
  }

  private async onChange(event: ArtifactChangeEvent): Promise<void> {
    const gone = event.kind === 'deleted';
    if (!gone && (event.artifact.type !== 'task' || event.artifact.assignee || !CLOSED_ARTIFACT_STATUSES.includes(event.artifact.status))) {
      return;
    }
    const id = gone ? event.id : event.artifact.id;
    try {
      if (!(await this.taskFolders.exists(event.conversationId, id))) {
        return;
      }
      const folder = this.taskFolders.resolvePath(event.conversationId, id);
      const released = await this.previewRelease.duringRelease(folder, () => this.taskFolders.release(event.conversationId, id));
      if (released.kept.length > 0) {
        this.logger.warn(`[Task Folder Kept] Conversation=${event.conversationId}, Folder=${id}: ${released.kept.join('; ')}`);
      } else if (released.deletedBranches.length > 0) {
        this.logger.log(`[Task Folder Released] Conversation=${event.conversationId}, Folder=${id}, DeletedBranches=${released.deletedBranches.join(', ')}`);
      }
    } catch (error) {
      this.logger.error(`[Task Folder Release Failed] Conversation=${event.conversationId}, Folder=${id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
