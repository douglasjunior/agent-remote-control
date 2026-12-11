import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { RecordedPreviewCommands } from '@agent-remote-control/protocol/project-preview';
import { reasonFrom } from '@agent-remote-control/protocol/server-message';
import { Injectable } from '@nestjs/common';

import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { EditPreviewCommandsUseCase } from '../../projects/use-cases/edit-preview-commands.use-case.js';
import { ReadProjectPreviewUseCase } from '../../projects/use-cases/read-project-preview.use-case.js';
import type { IClientConnection } from '../ports/client-transport.port.js';


type ProjectPreviewCommand = Extract<ClientCommand, { type: 'project.preview.get' | 'project.preview.save' }>;

/** The commands of a project's recorded preview that a person reads and edits, answered to the requester alone. */
@Injectable()
export class WebProjectPreviewService {
  constructor(
    private readonly read: ReadProjectPreviewUseCase,
    private readonly edit: EditPreviewCommandsUseCase,
  ) {}

  async handle(connection: IClientConnection, command: ProjectPreviewCommand): Promise<void> {
    const { requestId, project } = command;
    if (command.type === 'project.preview.get') {
      const recorded = await this.read.execute(project);
      connection.send(recorded.ok
        ? { type: 'project.preview', requestId, project, commands: commandsOf(recorded.preview), revision: recorded.revision }
        : { type: 'project.preview.result', requestId, project, result: { outcome: 'refused', ...reasonFrom(recorded) } });
      return;
    }
    const outcome = await this.edit.execute({ project, revision: command.revision, commands: command.commands });
    if ('ok' in outcome) {
      connection.send({ type: 'project.preview.result', requestId, project, result: { outcome: 'refused', ...reasonFrom(outcome) } });
      return;
    }
    connection.send({
      type: 'project.preview.result',
      requestId,
      project,
      result: outcome.outcome === 'conflict'
        ? { outcome: 'conflict', commands: commandsOf(outcome.preview), revision: outcome.revision }
        : outcome.outcome === 'invalid' ? { outcome: 'invalid', issues: outcome.issues.map(issue => ({ ...issue, path: [...issue.path] })) } : outcome,
    });
  }
}

/** What a person edits of a recorded preview: the commands of its steps and services, in their order. */
function commandsOf(preview: ProjectPreview | null): RecordedPreviewCommands | null {
  return preview === null
    ? null
    : {
      setup: preview.setup.map(({ name, command }) => ({ name, command })),
      services: preview.services.map(({ name, web, command, prepareCommand, buildCommand }) => ({ name, web, command, prepareCommand, buildCommand })),
    };
}
