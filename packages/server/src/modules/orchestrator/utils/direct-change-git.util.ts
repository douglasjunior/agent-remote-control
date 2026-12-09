import type { ProjectGitState } from '../../workspace/ports/project-git.port.js';


export type DirectChangeGitCheck =
  | { readonly ok: true; readonly branch: string; readonly head: string; readonly dirty: boolean }
  | { readonly ok: false; readonly reason: string };

export function checkDirectChangeGitState(
  state: ProjectGitState,
  projectName: string,
  taskId: string,
  action: string,
): DirectChangeGitCheck {
  if (state.kind === 'git_missing') {
    return { ok: false, reason: `Git is not installed on the computer that runs ARC, so ${taskId} cannot ${action}. Settings › General says how to install it.` };
  }
  if (state.kind === 'not_a_repo') {
    return { ok: false, reason: `Project folder "${projectName}" is not a git repository, so ${taskId} cannot ${action}.` };
  }
  if (!state.isOnDefaultBranch) {
    const current = state.branch ? `branch "${state.branch}"` : 'detached HEAD';
    const expected = state.defaultBranch ? `its default branch "${state.defaultBranch}"` : 'its default branch';
    return { ok: false, reason: `Project folder "${projectName}" is on ${current} instead of ${expected}, so ${taskId} cannot ${action}.` };
  }
  if (state.head === null) {
    return { ok: false, reason: `Project folder "${projectName}" has no commits yet, so ${taskId} cannot ${action}.` };
  }
  return { ok: true, branch: state.branch!, head: state.head, dirty: state.dirty };
}
