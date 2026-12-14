import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { RecordedPreviewCommands } from '@agent-remote-control/protocol/project-preview';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { reasonFrom } from '@agent-remote-control/protocol/server-message';
import { Injectable } from '@nestjs/common';

import type { ProjectPreviewWrite } from '../../projects/models/project-preview-write.model.js';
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
    connection.send({ type: 'project.preview.result', requestId, project, result: resultOf(outcome) });
  }
}

/** How a save ended, as the page reads it. */
function resultOf(outcome: ProjectPreviewWrite): Extract<ServerEvent, { type: 'project.preview.result' }>['result'] {
  switch (outcome.outcome) {
    case 'saved':
      return { outcome: 'saved', revision: outcome.revision };
    case 'invalid':
      return { outcome: 'invalid', issues: [...outcome.issues] };
    case 'conflict':
      return { outcome: 'conflict', commands: commandsOf(outcome.preview), revision: outcome.revision };
    case 'refused':
      return { outcome: 'refused', ...reasonFrom(outcome) };
  }
}

/** What a person edits of a recorded preview: the commands of its steps and services, in their order. */
function commandsOf(preview: ProjectPreview | null): RecordedPreviewCommands | null {
  return preview === null
    ? null
    : {
      setup: preview.setup.map(({ name, command }) => ({ name, command })),
      services: preview.services.map(({ name, web, command, cleanupCommand, prepareCommand, buildCommand }) => ({ name, web, command, cleanupCommand, prepareCommand, buildCommand })),
    };
}
