import type { ServiceVariables } from '@agent-remote-control/protocol/project-variables';
import type { Refused } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import { IProjectVariablesPort } from '../ports/project-variables.port.js';
import { noRecordedPreviewFailure, unknownProjectFailure, variablesRevision, visibleVariables } from '../utils/project-variables.util.js';


export type ProjectVariablesRead = { readonly ok: true; readonly services: readonly ServiceVariables[]; readonly revision: string };

/** The variables of the services of a project's recorded preview, values included, and their revision. */
@Injectable()
export class ReadProjectVariablesUseCase {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectVariablesPort) private readonly variables: IProjectVariablesPort,
  ) {}

  async execute(project: string): Promise<ProjectVariablesRead | Refused> {
    if (!(await this.workspace.listProjectFolders()).includes(project)) {
      return { ok: false, ...unknownProjectFailure(project) };
    }
    return this.variables.read<ProjectVariablesRead | Refused>(project, ({ preview, stored }) => {
      if (preview === null) {
        return { ok: false, ...noRecordedPreviewFailure(project) };
      }
      const services = visibleVariables(preview, stored);
      return { ok: true, services, revision: variablesRevision(services) };
    });
  }
}
