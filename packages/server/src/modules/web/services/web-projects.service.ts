import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IProjectsChangeNotifierPort } from '../../projects/ports/projects-change-notifier.port.js';
import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


/** Tells every web connection the project folders of the workspace whenever a project is created or removed. */
@Injectable()
export class WebProjectsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WebProjectsService.name);
  private unsubscribe?: () => void;

  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    private readonly registry: WebConnectionRegistryService,
    @Inject(IProjectsChangeNotifierPort) private readonly notifier: IProjectsChangeNotifierPort,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.notifier.onChange(() => this.broadcast());
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  private async broadcast(): Promise<void> {
    try {
      this.registry.broadcast({ type: 'projects.list', projects: [...await this.workspace.listProjectFolders()] });
    } catch (error) {
      this.logger.error(`projects_broadcast_failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
