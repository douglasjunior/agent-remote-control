import { hasValue, type ServiceVariableKeys } from '@agent-remote-control/protocol/project-variables';
import type { Refused } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import { IProjectVariablesPort } from '../ports/project-variables.port.js';
import { missingValue, noRecordedPreviewFailure, unknownProjectFailure, visibleVariables } from '../utils/project-variables.util.js';


export type VariableKeysList = { readonly ok: true; readonly services: readonly ServiceVariableKeys[]; readonly missing: boolean };

/** The keys of the services of a project's recorded preview and whether each has a value, never the values. */
@Injectable()
export class ListVariableKeysUseCase {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectVariablesPort) private readonly variables: IProjectVariablesPort,
  ) {}

  async execute(project: string): Promise<VariableKeysList | Refused> {
    if (!(await this.workspace.listProjectFolders()).includes(project)) {
      return { ok: false, ...unknownProjectFailure(project) };
    }
    return this.variables.read<VariableKeysList | Refused>(project, ({ preview, stored }) => {
      if (preview === null) {
        return { ok: false, ...noRecordedPreviewFailure(project) };
      }
      const services = visibleVariables(preview, stored);
      return {
        ok: true,
        services: services.map(({ service, variables }) => ({ service, keys: variables.map(({ key, value }) => ({ key, hasValue: hasValue(value) })) })),
        missing: missingValue(services),
      };
    });
  }
}
