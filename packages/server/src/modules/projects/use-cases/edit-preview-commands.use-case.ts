import type { PreviewCommands } from '@agent-remote-control/protocol/project-preview';
import { failureOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import type { ProjectPreview } from '../models/project-preview.model.js';
import { IProjectPreviewPort } from '../ports/project-preview.port.js';
import { previewIssues, previewRevision, type ProjectPreviewIssue, projectPreviewSchema } from '../utils/project-preview.util.js';


export type EditPreviewCommandsInput = {
  readonly project: string;
  /** The revision the person read, which the recorded preview must still have. */
  readonly revision: string;
  readonly commands: PreviewCommands;
};

export type EditPreviewCommandsOutcome =
  | { readonly outcome: 'saved'; readonly revision: string }
  | { readonly outcome: 'invalid'; readonly issues: readonly ProjectPreviewIssue[] }
  | { readonly outcome: 'conflict'; readonly preview: ProjectPreview | null; readonly revision: string | null }
  | Refused;

/**
 * Saves the commands a person edited in the recorded preview of a project: the commands of its setup steps and the
 * command, preparation and build of its services, matched by name and order; everything else stays as recorded. The
 * preview must still be the one the person read (the same revision, the same steps and services), or the edit is a
 * conflict that answers what it holds now; commands that break a rule of the preview save nothing and answer every
 * issue. Saving stops the running previews of the project, which open again with it.
 */
@Injectable()
export class EditPreviewCommandsUseCase {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectPreviewPort) private readonly previews: IProjectPreviewPort,
  ) {}

  async execute(input: EditPreviewCommandsInput): Promise<EditPreviewCommandsOutcome> {
    if (!(await this.workspace.listProjectFolders()).includes(input.project)) {
      return { ok: false, ...failureOf('preview.unknownProject', { project: input.project }) };
    }
    let outcome: EditPreviewCommandsOutcome = { ok: false, ...failureOf('projectPreview.notRecorded', { project: input.project }) };
    const saved = await this.previews.update(input.project, (current) => {
      if (current === null) {
        return undefined;
      }
      const edited = withCommands(current, input.commands);
      if (previewRevision(current) !== input.revision || edited === undefined) {
        outcome = { outcome: 'conflict', preview: current, revision: previewRevision(current) };
        return undefined;
      }
      const parsed = projectPreviewSchema.safeParse(edited);
      if (!parsed.success) {
        outcome = { outcome: 'invalid', issues: previewIssues(parsed.error) };
        return undefined;
      }
      return parsed.data;
    });
    return saved === undefined ? outcome : { outcome: 'saved', revision: previewRevision(saved) };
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
      const { command, prepareCommand, buildCommand } = commands.services[index];
      return { ...service, command, prepareCommand: blankAsNull(prepareCommand), buildCommand: blankAsNull(buildCommand) };
    }),
  };
}

function blankAsNull(command: string | null): string | null {
  return command === null || command.trim() === '' ? null : command;
}
