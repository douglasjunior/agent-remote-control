import { UNSET_LABEL } from '../constants/unset-label.constant.js';
import type { TurnAgentInfo } from '../models/turn-agent-info.model.js';
import type { DirectChangeIssue } from '../services/direct-change.service.js';
import { escapeTagAttribute } from '../utils/protocol-tag.util.js';


/** What a result says about the agent that produced it, besides its role and project. */
export type AgentResultDetails = {
  /**
   * `stopped`: the user ended the work on its artifact before the agent finished. `steered`, `queued` and
   * `interrupted` are receipts of a delegation to an agent already at work, whose result comes later.
   */
  readonly status?: 'failed' | 'stopped' | 'steered' | 'queued' | 'interrupted';
  readonly agentInfo?: TurnAgentInfo;
  readonly artifactId?: string;
  /** The verdict that opens the agent's final answer, as the status flow of its role writes it. */
  readonly verdict?: string;
  /** The status of the artifact when the agent finished, which the CEO sets next from the result. */
  readonly artifactStatus?: string;
  /** The user set that status while the agent worked, which makes it their decision. */
  readonly artifactStatusByUser?: boolean;
  /** Structured server-side issue on a direct-change delegation (uncommitted changes, branch drift, or git error). */
  readonly directChangeIssue?: DirectChangeIssue;
};

function formatDirectChangeIssue(issue: DirectChangeIssue): string {
  switch (issue.kind) {
    case 'uncommitted_changes':
      return `Project "${issue.projectName}" still has uncommitted changes, so the task is incomplete. Send the Developer back to finish or revert them, or undo the task.`;
    case 'wrong_branch':
      return `Project "${issue.projectName}" is on ${issue.actualBranch ? `branch "${issue.actualBranch}"` : 'detached HEAD'} instead of "${issue.expectedBranch}", so the task is incomplete.`;
    case 'git_missing':
      return `Git is not installed on the computer that runs ARC, so the commits in project "${issue.projectName}" cannot be checked and the task is incomplete. Settings › General says how to install it.`;
    case 'not_a_repo':
      return `Project folder "${issue.projectName}" is no longer a git repository, so its commits cannot be checked and the task is incomplete.`;
    case 'git_error':
      return `Could not verify the commits in project "${issue.projectName}" (${issue.message}), so the task is incomplete.`;
    case 'commits_remaining':
      return `Project "${issue.projectName}" still has commits recorded for this task, so it cannot be switched away. Send the Developer back or undo the task.`;
  }
}

/** The block that hands an agent's output to the CEO. */
export function buildAgentResult(
  role: string,
  projectName: string | undefined,
  body: string,
  details: AgentResultDetails = {},
): string {
  const project = projectName ? ` project="${projectName}"` : '';
  const artifact = details.artifactId
    ? ` artifact="${details.artifactId}"${details.verdict ? ` verdict="${details.verdict}"` : ''}${details.artifactStatus ? ` artifact_status="${details.artifactStatus}"` : ''}${details.artifactStatusByUser ? ' artifact_status_by="user"' : ''}`
    : '';
  const { agentInfo } = details;
  const config = agentInfo
    ? ` agent="${escapeTagAttribute(agentInfo.agentName)}" model="${escapeTagAttribute(agentInfo.modelName ?? UNSET_LABEL)}" effort="${escapeTagAttribute(agentInfo.effortName ?? UNSET_LABEL)}"`
    : '';
  const status = details.status ? ` status="${details.status}"` : '';
  const content = details.directChangeIssue
    ? [body, formatDirectChangeIssue(details.directChangeIssue)].filter(Boolean).join('\n\n')
    : body;
  return `<agent_result role="${role}"${project}${artifact}${config}${status}>\n${content}\n</agent_result>`;
}
