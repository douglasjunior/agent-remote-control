import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IProjectVariablesPort } from '../../projects/ports/project-variables.port.js';
import { errorCodeOf } from '../utils/preview-run.util.js';

import { PreviewRunsService } from './preview-runs.service.js';


/** A project whose variables are saved relaunches, in its active previews, the services whose passed variables changed. */
@Injectable()
export class PreviewVariablesChangesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PreviewVariablesChangesService.name);
  private unsubscribe?: () => void;

  constructor(
    @Inject(IProjectVariablesPort) private readonly variables: IProjectVariablesPort,
    private readonly runs: PreviewRunsService,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.variables.onChange((project) => {
      this.runs.applyVariables(project).catch((error: unknown) => {
        this.logger.error(`preview_variables_apply_failed: ${project}: ${errorCodeOf(error)}`);
      });
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }
}
