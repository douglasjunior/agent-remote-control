import type { ProjectTemplateId } from '@agent-remote-control/protocol/project';

import type {
  ArtifactRefinement,
  ArtifactStatus,
  ArtifactType,
  PullRequestInput,
  SectionChange,
} from '../../artifacts/models/artifact.model.js';
import type { ProjectPreview } from '../../projects/models/project-preview.model.js';

import type { AgentInterface } from './agent-interface.model.js';


/**
 * What an agent asked the orchestrator for in one response: reading or changing the board, or reading and writing skills. A `parent` or `dependsOn` value is an artifact id or the
 * `ref` of an artifact created earlier in the same response; `null` clears it.
 */
export type AgentRequest =
  | {
    readonly kind: 'list';
    readonly types?: readonly ArtifactType[];
    readonly statuses?: readonly ArtifactStatus[] | 'all';
    readonly parent?: string | null;
    readonly project?: string;
  }
  | { readonly kind: 'read'; readonly ids: readonly string[]; readonly tree: boolean }
  | {
    readonly kind: 'create';
    readonly ref?: string;
    readonly type: ArtifactType;
    readonly title: string;
    readonly parent?: string | null;
    /** The project of a task. */
    readonly project?: string;
    /** The projects of a feature. */
    readonly projects?: readonly string[];
    readonly dependsOn?: readonly string[];
    readonly refinement?: Partial<ArtifactRefinement>;
    readonly sections: readonly SectionChange[];
  }
  | {
    readonly kind: 'update';
    readonly id: string;
    readonly title?: string;
    readonly status?: ArtifactStatus;
    readonly parent?: string | null;
    /** Moves a task to another project of its feature. */
    readonly project?: string;
    /** Replaces the projects of a feature. */
    readonly projects?: readonly string[];
    readonly dependsOn?: readonly string[];
    readonly refinement?: Partial<ArtifactRefinement>;
    readonly branch?: string | null;
    readonly note?: string;
    readonly sections: readonly SectionChange[];
    readonly pullRequests: readonly PullRequestInput[];
  }
  | { readonly kind: 'comment'; readonly id: string; readonly text: string }
  | { readonly kind: 'skill_read'; readonly names: readonly string[] }
  | { readonly kind: 'skill_list' }
  | {
    readonly kind: 'skill_write';
    readonly name: string;
    readonly description: string;
    readonly roles: readonly string[];
    readonly content: string;
  }
  | { readonly kind: 'project_create'; readonly name: string; readonly template: ProjectTemplateId }
  | { readonly kind: 'project_get_preview'; readonly project: string }
  /**
   * The preview as written, checked against `projectPreviewSchema` when it runs, and the revision the agent read
   * (`null`: none was recorded), which the recorded preview must still have.
   */
  | { readonly kind: 'project_set_preview'; readonly project: string; readonly revision: string | null; readonly preview: ProjectPreview }
  | { readonly kind: 'project_get_variables'; readonly project: string }
  | { readonly kind: 'project_add_variables'; readonly project: string; readonly service: string; readonly keys: readonly string[] }
  | {
    readonly kind: 'preview_show';
    readonly project?: string;
    readonly task?: string;
    readonly service?: string;
  }
  | {
    readonly kind: 'task_undo';
    readonly task: string;
  }
  /** A tag that could not be read; its reason goes back to the agent among the results. */
  | { readonly kind: 'invalid'; readonly tag: string; readonly reason: string };

/** The agent whose response carried the requests, with the delegation and artifact it works on, if any. */
export type AgentRequester = {
  readonly role: string;
  readonly roleName: string;
  readonly conversationId: string;
  readonly delegationId?: string;
  readonly artifactId?: string;
  /** The interface of the agent's session, which the skills it reads are written for; `tags` when absent. */
  readonly agentInterface?: AgentInterface;
};
