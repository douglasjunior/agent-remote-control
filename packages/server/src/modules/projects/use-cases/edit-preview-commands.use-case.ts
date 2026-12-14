import type { PreviewCommands } from '@agent-remote-control/protocol/project-preview';
import { failureOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import type { ProjectPreviewWrite } from '../models/project-preview-write.model.js';
import type { ProjectPreview } from '../models/project-preview.model.js';
import { IProjectPreviewPort } from '../ports/project-preview.port.js';
import { writeAtRevision } from '../utils/project-preview-write.util.js';


export type EditPreviewCommandsInput = {
  readonly project: string;
  /** The revision the person read, which the recorded preview must still have. */
  readonly revision: string;
  readonly commands: PreviewCommands;
};

/**
 * Saves the commands a person edited in the recorded preview of a project: the commands of its setup steps and the
 * command, preparation and build of its services, matched by name and order; everything else stays as recorded. The
 * preview must still be the one the person read (the same revision, the same steps and services), or the edit is a
 * conflict. Saving stops the running previews of the project, which open again with it.
 */
@Injectable()
export class EditPreviewCommandsUseCase {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectPreviewPort) private readonly previews: IProjectPreviewPort,
  ) {}

  async execute({ project, revision, commands }: EditPreviewCommandsInput): Promise<ProjectPreviewWrite> {
    if (!(await this.workspace.listProjectFolders()).includes(project)) {
      return { outcome: 'refused', ...failureOf('preview.unknownProject', { project }) };
    }
    return this.previews.update(project, current => writeAtRevision(current, revision, current === null ? undefined : withCommands(current, commands)));
  }
}

/** The preview with the edited commands, or `undefined` when the edit names other steps or services than it has. */
function withCommands(preview: ProjectPreview, commands: PreviewCommands): ProjectPreview | undefined {
  const sameNames = (recorded: readonly { readonly name: string }[], edited: readonly { readonly name: string }[]) =>
    recorded.length === edited.length && recorded.every((entry, index) => entry.name === edited[index].name);
  if (!sameNames(preview.setup, commands.setup) || !sameNames(preview.services, commands.services)) {
    return undefined;
  }
  return {
    setup: preview.setup.map((step, index) => ({ ...step, command: commands.setup[index].command })),
    services: preview.services.map((service, index) => {
      const { command, cleanupCommand, prepareCommand, buildCommand } = commands.services[index];
      return { ...service, command, cleanupCommand: blankAsNull(cleanupCommand), prepareCommand: blankAsNull(prepareCommand), buildCommand: blankAsNull(buildCommand) };
    }),
  };
}

function blankAsNull(command: string | null): string | null {
  return command === null || command.trim() === '' ? null : command;
}
