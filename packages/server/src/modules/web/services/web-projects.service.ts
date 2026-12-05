import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IProjectsChangeNotifierPort } from '../../projects/ports/projects-change-notifier.port.js';
import { CreateProjectFromTemplateUseCase } from '../../projects/use-cases/create-project-from-template.use-case.js';
import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


type ProjectCreateCommand = Extract<ClientCommand, { type: 'project.create' }>;

/** The projects of the workspace the web user creates; every connection learns of a new one. */
@Injectable()
export class WebProjectsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WebProjectsService.name);
  private unsubscribe?: () => void;

  constructor(
    private readonly createProject: CreateProjectFromTemplateUseCase,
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

  async create(connection: IClientConnection, command: ProjectCreateCommand): Promise<void> {
    const result = await this.createProject.execute({ template: command.template, name: command.name });
    connection.send({ type: 'project.result', requestId: command.requestId, ...result });
  }

  private async broadcast(): Promise<void> {
    try {
      this.registry.broadcast({ type: 'projects.list', projects: [...await this.workspace.listProjectFolders()] });
    } catch (error) {
      this.logger.error(`projects_broadcast_failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
