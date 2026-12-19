import { compareVariableKeys, hasValue, MAX_VARIABLES_PER_SERVICE, variableKeyProblem, variableKeyProblemParams, type ServiceVariableKeys } from '@agent-remote-control/protocol/project-variables';
import { failureOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import { IProjectVariablesPort, type StoredVariable } from '../ports/project-variables.port.js';
import { noRecordedPreviewFailure, unknownProjectFailure, visibleServices } from '../utils/project-variables.util.js';


export type AddVariableKeysInput = { readonly project: string; readonly service: string; readonly keys: readonly string[] };

export type VariableKeysAdded = { readonly ok: true; readonly keys: ServiceVariableKeys['keys'] };

/**
 * Adds keys, with no value, to a service of a project's recorded preview. A key the service already holds
 * (ignoring case) is left as it is; nothing here sets, changes or removes a value.
 */
@Injectable()
export class AddVariableKeysUseCase {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectVariablesPort) private readonly variables: IProjectVariablesPort,
  ) {}

  async execute({ project, service, keys }: AddVariableKeysInput): Promise<VariableKeysAdded | Refused> {
    if (!(await this.workspace.listProjectFolders()).includes(project)) {
      return { ok: false, ...unknownProjectFailure(project) };
    }
    return this.variables.update<VariableKeysAdded | Refused>(project, ({ preview, stored }) => {
      if (preview === null) {
        return { result: { ok: false, ...noRecordedPreviewFailure(project) } };
      }
      if (!visibleServices(preview).includes(service)) {
        return { result: { ok: false, ...failureOf('projectVariables.unknownService', { project, service }) } };
      }
      for (const key of keys) {
        const problem = variableKeyProblem(key);
        if (problem !== null) {
          return { result: { ok: false, ...failureOf(problem, variableKeyProblemParams(key)) } };
        }
      }
      const held = stored.filter(row => row.service === service);
      const added: StoredVariable[] = [];
      for (const key of keys) {
        if (![...held, ...added].some(row => compareVariableKeys(row.key, key) === 0)) {
          added.push({ service, key, value: '' });
        }
      }
      if (held.length + added.length > MAX_VARIABLES_PER_SERVICE) {
        return { result: { ok: false, ...failureOf('projectVariables.tooManyKeys', { max: MAX_VARIABLES_PER_SERVICE }) } };
      }
      const rows = [...held, ...added].sort((a, b) => compareVariableKeys(a.key, b.key));
      const result: VariableKeysAdded = { ok: true, keys: rows.map(({ key, value }) => ({ key, hasValue: hasValue(value) })) };
      return added.length === 0 ? { result } : { change: { services: [service], rows }, result };
    });
  }
}
