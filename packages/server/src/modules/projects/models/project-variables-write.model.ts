import type { ProjectVariableIssue, ServiceVariables } from '@agent-remote-control/protocol/project-variables';
import type { Failure } from '@agent-remote-control/protocol/server-message';


/**
 * How a save of a project's variables at the revision the writer read ended: saved, with the revision of what the visible services
 * hold; invalid, with every rule it breaks; a conflict when the variables or the recorded
 * services changed since they were read, with what they hold now; or refused, saying why.
 */
export type ProjectVariablesWrite =
  | { readonly outcome: 'saved'; readonly revision: string }
  | { readonly outcome: 'invalid'; readonly issues: readonly ProjectVariableIssue[] }
  | { readonly outcome: 'conflict'; readonly services: readonly ServiceVariables[]; readonly revision: string }
  | ({ readonly outcome: 'refused' } & Failure);
