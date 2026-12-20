import type { ServiceVariableKeys } from '@agent-remote-control/protocol/project-variables';
import type { Failure } from '@agent-remote-control/protocol/server-message';


/** The keys of each service of `project` and whether each has a value, written for an agent: never a value. */
export function variablesListText(project: string, services: readonly ServiceVariableKeys[]): string {
  const lines = services.map(({ service, keys }) =>
    `- ${service}: ${keys.length > 0 ? keys.map(({ key, hasValue }) => `${key} (${hasValue ? 'has a value' : 'no value'})`).join(', ') : 'no keys'}`);
  const waiting = services.some(({ keys }) => keys.some(({ hasValue }) => !hasValue));
  const note = waiting ? ['Keys with no value wait for the person to fill them in Preview → Variables; their values never reach you.'] : [];
  return [`Variables of project "${project}":`, ...lines, ...note].join('\n');
}

/** A refusal's English reason followed by the code the web app translates it from. */
export function refusalText({ error, code }: Failure): string {
  return code === undefined ? error : `${error} (code: ${code})`;
}
