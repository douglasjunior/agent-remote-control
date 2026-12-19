import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import { saveCommandBytes } from '@agent-remote-control/protocol/project-variables';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { reasonFrom } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import type { ProjectVariablesWrite } from '../../projects/models/project-variables-write.model.js';
import { IProjectPreviewPort } from '../../projects/ports/project-preview.port.js';
import { IProjectVariablesPort } from '../../projects/ports/project-variables.port.js';
import { ListVariableKeysUseCase } from '../../projects/use-cases/list-variable-keys.use-case.js';
import { ReadProjectVariablesUseCase } from '../../projects/use-cases/read-project-variables.use-case.js';
import { SaveProjectVariablesUseCase } from '../../projects/use-cases/save-project-variables.use-case.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


type ProjectVariablesCommand = Extract<ClientCommand, { type: 'project.variables.get' | 'project.variables.keys' | 'project.variables.save' }>;

/**
 * The variables of a project's services for the browser: the commands that read and save them are answered to the
 * requester alone, and every change of the stored variables or of the recorded services is broadcast to the open connections without values, only whether a visible key has none.
 */
@Injectable()
export class WebProjectVariablesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WebProjectVariablesService.name);
  private unsubscribers: (() => void)[] = [];

  constructor(
    private readonly read: ReadProjectVariablesUseCase,
    private readonly save: SaveProjectVariablesUseCase,
    private readonly keys: ListVariableKeysUseCase,
    @Inject(IProjectVariablesPort) private readonly variables: IProjectVariablesPort,
    @Inject(IProjectPreviewPort) private readonly previews: IProjectPreviewPort,
    private readonly registry: WebConnectionRegistryService,
  ) {}

  onModuleInit(): void {
    this.unsubscribers = [
      this.variables.onChange(project => void this.broadcast(project)),
      this.previews.onChange(project => void this.broadcast(project)),
    ];
  }

  onModuleDestroy(): void {
    this.unsubscribers.forEach(unsubscribe => unsubscribe());
    this.unsubscribers = [];
  }

  async handle(connection: IClientConnection, command: ProjectVariablesCommand): Promise<void> {
    const { requestId, project } = command;
    switch (command.type) {
      case 'project.variables.get': {
        const read = await this.read.execute(project);
        connection.send(read.ok
          ? { type: 'project.variables', requestId, project, services: [...read.services], revision: read.revision }
          : { type: 'project.variables.result', requestId, project, result: { outcome: 'refused', ...reasonFrom(read) } });
        return;
      }
      case 'project.variables.keys': {
        const listed = await this.keys.execute(project);
        connection.send(listed.ok
          ? { type: 'project.variables.keyList', requestId, project, services: [...listed.services], missing: listed.missing }
          : { type: 'project.variables.result', requestId, project, result: { outcome: 'refused', ...reasonFrom(listed) } });
        return;
      }
      case 'project.variables.save': {
        const outcome = await this.save.execute({ project, revision: command.revision, services: command.services, commandBytes: saveCommandBytes(command) });
        connection.send({ type: 'project.variables.result', requestId, project, result: resultOf(outcome) });
        return;
      }
    }
  }

  private async broadcast(project: string): Promise<void> {
    try {
      const listed = await this.keys.execute(project);
      this.registry.broadcast({ type: 'project.variables.changed', project, missing: listed.ok && listed.missing });
    } catch (error) {
      this.logger.warn(`Could not tell the connections that the variables of "${project}" changed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/** How a save ended, as the page reads it. */
function resultOf(outcome: ProjectVariablesWrite): Extract<ServerEvent, { type: 'project.variables.result' }>['result'] {
  switch (outcome.outcome) {
    case 'saved':
      return { outcome: 'saved', revision: outcome.revision };
    case 'invalid':
      return { outcome: 'invalid', issues: [...outcome.issues] };
    case 'conflict':
      return { outcome: 'conflict', services: [...outcome.services], revision: outcome.revision };
    case 'refused':
      return { outcome: 'refused', ...reasonFrom(outcome) };
  }
}
