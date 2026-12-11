import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IProjectPreviewPort } from '../../projects/ports/project-preview.port.js';

import { PreviewRunsService } from './preview-runs.service.js';


/**
 * A project whose preview is recorded again (by an agent, or with the commands a person edited) stops its running previews, as `changed`, so the next open runs the
 * new setup steps and services instead of the ones it started with.
 */
@Injectable()
export class PreviewChangesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PreviewChangesService.name);
  private unsubscribe?: () => void;

  constructor(
    @Inject(IProjectPreviewPort) private readonly previews: IProjectPreviewPort,
    private readonly runs: PreviewRunsService,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.previews.onChange((project) => {
      this.runs.stopProject(project).catch((error: unknown) => {
        this.logger.error(`preview_stop_failed: ${project}: ${error instanceof Error ? error.message : String(error)}`);
      });
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }
}
