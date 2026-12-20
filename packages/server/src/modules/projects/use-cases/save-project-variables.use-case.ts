import { saveTooLargeIssue, variableIssues, type ServiceVariables } from '@agent-remote-control/protocol/project-variables';
import { Inject, Injectable } from '@nestjs/common';

import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import type { ProjectVariablesWrite } from '../models/project-variables-write.model.js';
import { IProjectVariablesPort } from '../ports/project-variables.port.js';
import { noRecordedPreviewFailure, sortedVariables, unknownProjectFailure, variablesRevision, visibleVariables } from '../utils/project-variables.util.js';


export type SaveProjectVariablesInput = {
  readonly project: string;
  /** The revision the writer read, which the visible variables must still have. */
  readonly revision: string;
  /** The variables of every visible service, in recorded order. */
  readonly services: readonly ServiceVariables[];
  /** The UTF-8 bytes of the command that carried the save. */
  readonly commandBytes: number;
};

/**
 * Replaces the variables of the services of a project's recorded preview with the ones the person edited, only
 * while they are still at the revision the person read. The stored variables of services the recorded preview
 * lacks are left as they are.
 */
@Injectable()
export class SaveProjectVariablesUseCase {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectVariablesPort) private readonly variables: IProjectVariablesPort,
  ) {}

  async execute({ project, revision, services, commandBytes }: SaveProjectVariablesInput): Promise<ProjectVariablesWrite> {
    if (!(await this.workspace.listProjectFolders()).includes(project)) {
      return { outcome: 'refused', ...unknownProjectFailure(project) };
    }
    return this.variables.update<ProjectVariablesWrite>(project, ({ preview, stored }) => {
      if (preview === null) {
        return { result: { outcome: 'refused', ...noRecordedPreviewFailure(project) } };
      }
      const current = visibleVariables(preview, stored);
      const currentRevision = variablesRevision(current);
      const sameServices = services.length === current.length && services.every(({ service }, index) => service === current[index].service);
      if (revision !== currentRevision || !sameServices) {
        return { result: { outcome: 'conflict', services: current, revision: currentRevision } };
      }
      const tooLarge = saveTooLargeIssue(commandBytes);
      const issues = [...(tooLarge === null ? [] : [tooLarge]), ...variableIssues(services)];
      if (issues.length > 0) {
        return { result: { outcome: 'invalid', issues } };
      }
      const saved = sortedVariables(services);
      const savedRevision = variablesRevision(saved);
      if (savedRevision === currentRevision) {
        return { result: { outcome: 'saved', revision: currentRevision } };
      }
      return {
        change: {
          services: saved.map(({ service }) => service),
          rows: saved.flatMap(({ service, variables }) => variables.map(({ key, value }) => ({ service, key, value }))),
        },
        result: { outcome: 'saved', revision: savedRevision },
      };
    });
  }
}
