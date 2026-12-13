import { failureOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import type { ProjectPreviewWrite } from '../models/project-preview-write.model.js';
import type { ProjectPreview } from '../models/project-preview.model.js';
import { IProjectPreviewPort } from '../ports/project-preview.port.js';
import { writeAtRevision } from '../utils/project-preview-write.util.js';


export type RecordProjectPreviewInput = {
  readonly project: string;
  /** The preview as the agent wrote it, which `projectPreviewSchema` checks. */
  readonly preview: ProjectPreview;
  /** The revision the agent read, which the recorded preview must still have; `null` when none was recorded. */
  readonly revision: string | null;
};

/**
 * Records the whole preview an agent wrote for a project, replacing the one it read: a preview recorded or edited
 * since (by the person, say) is a conflict, so nothing overwrites a change the agent has not seen. Recording stops
 * the running previews of the project, which open again with it.
 */
@Injectable()
export class RecordProjectPreviewUseCase {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectPreviewPort) private readonly previews: IProjectPreviewPort,
  ) {}

  async execute({ project, preview, revision }: RecordProjectPreviewInput): Promise<ProjectPreviewWrite> {
    if (!(await this.workspace.listProjectFolders()).includes(project)) {
      return { outcome: 'refused', ...failureOf('preview.unknownProject', { project }) };
    }
    return this.previews.update(project, current => writeAtRevision(current, revision, preview));
  }
}
