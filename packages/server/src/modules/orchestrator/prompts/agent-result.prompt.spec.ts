import { describe, expect, it } from '@rstest/core';

import { buildAgentResult } from './agent-result.prompt.js';


describe('agent-result.prompt', () => {
  it('should wrap the output with the role alone when nothing else is known', () => {
    expect(buildAgentResult('GIT_OPS', undefined, 'Cloned.')).toBe('<agent_result role="GIT_OPS">\nCloned.\n</agent_result>');
  });

  it('should name the project, the artifact and its status, the agent that ran it and how it ended', () => {
    expect(buildAgentResult('DEVELOPER', 'shop', 'Stopped.', {
      artifactId: 'T-1',
      artifactStatus: 'cancelled',
      artifactStatusByUser: true,
      agentInfo: { roleName: 'Developer', agentName: 'Codex "cli"' },
      status: 'stopped',
    })).toBe('<agent_result role="DEVELOPER" project="shop" artifact="T-1" artifact_status="cancelled" artifact_status_by="user" agent="Codex &quot;cli&quot;" model="default" effort="default" status="stopped">\nStopped.\n</agent_result>');
  });

  it('should leave out a status nobody read', () => {
    expect(buildAgentResult('QA', 'shop', 'Done.', { artifactId: 'T-2' })).toBe('<agent_result role="QA" project="shop" artifact="T-2">\nDone.\n</agent_result>');
  });

  it('should put the verdict after the artifact and before its status', () => {
    expect(buildAgentResult('DEVELOPER', 'shop', 'DONE\nPushed.', { artifactId: 'T-1', verdict: 'DONE', artifactStatus: 'in_review' }))
      .toBe('<agent_result role="DEVELOPER" project="shop" artifact="T-1" verdict="DONE" artifact_status="in_review">\nDONE\nPushed.\n</agent_result>');
  });

  it('should leave the verdict out without an artifact', () => {
    expect(buildAgentResult('DEVELOPER', 'shop', 'DONE', { verdict: 'DONE' })).toBe('<agent_result role="DEVELOPER" project="shop">\nDONE\n</agent_result>');
  });

  it('should render structured directChangeIssue details inside the result', () => {
    expect(buildAgentResult('DEVELOPER', 'shop', 'DONE', {
      artifactId: 'T-1',
      verdict: 'INCOMPLETE',
      directChangeIssue: { kind: 'uncommitted_changes', projectName: 'shop' },
    })).toContain('Project "shop" still has uncommitted changes, so the task is incomplete.');

    expect(buildAgentResult('DEVELOPER', 'shop', 'DONE', {
      artifactId: 'T-1',
      verdict: 'INCOMPLETE',
      directChangeIssue: { kind: 'wrong_branch', projectName: 'shop', expectedBranch: 'main', actualBranch: 'feat/x' },
    })).toContain('Project "shop" is on branch "feat/x" instead of "main", so the task is incomplete.');

    expect(buildAgentResult('DEVELOPER', 'shop', 'DONE', {
      artifactId: 'T-1',
      verdict: 'INCOMPLETE',
      directChangeIssue: { kind: 'wrong_branch', projectName: 'shop', expectedBranch: 'main', actualBranch: null },
    })).toContain('Project "shop" is on detached HEAD instead of "main", so the task is incomplete.');

    expect(buildAgentResult('DEVELOPER', 'shop', 'DONE', {
      artifactId: 'T-1',
      verdict: 'INCOMPLETE',
      directChangeIssue: { kind: 'git_missing', projectName: 'shop' },
    })).toContain('Git is not installed on the computer that runs ARC, so the commits in project "shop" cannot be checked and the task is incomplete.');

    expect(buildAgentResult('DEVELOPER', 'shop', 'DONE', {
      artifactId: 'T-1',
      verdict: 'INCOMPLETE',
      directChangeIssue: { kind: 'not_a_repo', projectName: 'shop' },
    })).toContain('Project folder "shop" is no longer a git repository, so its commits cannot be checked and the task is incomplete.');

    expect(buildAgentResult('DEVELOPER', 'shop', 'DONE', {
      artifactId: 'T-1',
      verdict: 'INCOMPLETE',
      directChangeIssue: { kind: 'git_error', projectName: 'shop', message: 'git failed' },
    })).toContain('Could not verify the commits in project "shop" (git failed), so the task is incomplete.');

    expect(buildAgentResult('DEVELOPER', 'shop', 'TOO_BIG', {
      artifactId: 'T-1',
      verdict: 'INCOMPLETE',
      directChangeIssue: { kind: 'commits_remaining', projectName: 'shop' },
    })).toContain('Project "shop" still has commits recorded for this task, so it cannot be switched away.');
  });
});
