import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import { Inject, Injectable } from '@nestjs/common';

import { CreateProjectFromTemplateUseCase } from '../../projects/use-cases/create-project-from-template.use-case.js';
import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


type ProjectCreateCommand = Extract<ClientCommand, { type: 'project.create' }>;

/** The projects of the workspace the web user creates; every connection learns of a new one. */
@Injectable()
export class WebProjectsService {
  constructor(
    private readonly createProject: CreateProjectFromTemplateUseCase,
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    private readonly registry: WebConnectionRegistryService,
  ) {}

  async create(connection: IClientConnection, command: ProjectCreateCommand): Promise<void> {
    const result = await this.createProject.execute({ template: command.template, name: command.name });
    connection.send({ type: 'project.result', requestId: command.requestId, ...result });
    if (result.ok) {
      this.registry.broadcast({ type: 'projects.list', projects: [...await this.workspace.listProjectFolders()] });
    }
  }
}
