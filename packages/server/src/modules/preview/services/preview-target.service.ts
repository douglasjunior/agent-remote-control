import { Inject, Injectable } from '@nestjs/common';

import { IProjectSettingsPort } from '../../projects/ports/project-settings.port.js';
import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';


export type PreviewTarget = {
  readonly project: string;
  /** Where the dev server runs: the project folder, or the folder given (a task folder of the project). */
  readonly folder: string;
  readonly devCommand: string | null;
};

/** The folder and dev command of the project a preview is asked for. */
@Injectable()
export class PreviewTargetService {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectSettingsPort) private readonly projectSettings: IProjectSettingsPort,
  ) {}

  /** `null` when the workspace has no such project. */
  async resolve(project: string, folder?: string): Promise<PreviewTarget | null> {
    if (!(await this.workspace.listProjectFolders()).includes(project)) {
      return null;
    }
    const { devCommand } = await this.projectSettings.get(project);
    return { project, folder: folder ?? this.workspace.resolveRepositoryPath(project), devCommand };
  }

  async saveDevCommand(project: string, devCommand: string): Promise<void> {
    await this.projectSettings.save(project, { devCommand });
  }
}
