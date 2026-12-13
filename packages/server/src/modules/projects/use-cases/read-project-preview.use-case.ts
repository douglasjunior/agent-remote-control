import { failureOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import type { RecordedProjectPreview } from '../models/project-preview-write.model.js';
import { IProjectPreviewPort } from '../ports/project-preview.port.js';
import { recordedOf } from '../utils/project-preview-write.util.js';


export type RecordedPreview = { readonly ok: true } & RecordedProjectPreview;

/** The recorded preview of a project of the workspace and its revision, both `null` while none is recorded. */
@Injectable()
export class ReadProjectPreviewUseCase {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectPreviewPort) private readonly previews: IProjectPreviewPort,
  ) {}

  async execute(project: string): Promise<RecordedPreview | Refused> {
    if (!(await this.workspace.listProjectFolders()).includes(project)) {
      return { ok: false, ...failureOf('preview.unknownProject', { project }) };
    }
    return { ok: true, ...recordedOf(await this.previews.get(project)) };
  }
}
