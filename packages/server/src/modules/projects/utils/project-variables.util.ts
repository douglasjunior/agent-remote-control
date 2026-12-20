import { compareVariableKeys, hasValue, type ServiceVariables } from '@agent-remote-control/protocol/project-variables';
import { failureOf } from '@agent-remote-control/protocol/server-message';
import { createHash } from 'node:crypto';

import type { ProjectPreview } from '../models/project-preview.model.js';
import type { StoredVariable } from '../ports/project-variables.port.js';


const REVISION_LENGTH = 16;

/** The names of the recorded services, in recorded order: the ones whose variables are shown and saved. */
export function visibleServices(preview: ProjectPreview): string[] {
  return preview.services.map(service => service.name);
}

/** The variables of the recorded services in recorded order, each service's keys in display order; stored rows of other services are left out. */
export function visibleVariables(preview: ProjectPreview, stored: readonly StoredVariable[]): ServiceVariables[] {
  return sortedVariables(
    visibleServices(preview).map(service => ({
      service,
      variables: stored.filter(row => row.service === service).map(row => ({ key: row.key, value: row.value })),
    })),
  );
}

/** `services` with each service's keys in display order. */
export function sortedVariables(services: readonly ServiceVariables[]): ServiceVariables[] {
  return services.map(({ service, variables }) => ({ service, variables: [...variables].sort((a, b) => compareVariableKeys(a.key, b.key)) }));
}

/** Identifies the visible variables: it changes with a service, a key or a value. */
export function variablesRevision(services: readonly ServiceVariables[]): string {
  const content = services.map(({ service, variables }) => [service, variables.map(({ key, value }) => [key, value])]);
  return createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, REVISION_LENGTH);
}

/** Whether a key of any service has no value. */
export function missingValue(services: readonly ServiceVariables[]): boolean {
  return services.some(({ variables }) => variables.some(({ value }) => !hasValue(value)));
}

/** The refusal for a project that is not a folder of the workspace. */
export function unknownProjectFailure(project: string) {
  return failureOf('preview.unknownProject', { project });
}

/** The refusal for a project whose preview no agent has recorded. */
export function noRecordedPreviewFailure(project: string) {
  return failureOf('projectVariables.noRecordedPreview', { project });
}
