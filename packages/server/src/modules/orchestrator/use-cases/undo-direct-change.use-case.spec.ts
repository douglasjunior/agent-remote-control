import { Logger } from '@nestjs/common';
import { describe, expect, it, rs } from '@rstest/core';

import { buildArtifact } from '../../artifacts/testing/artifact.fixture.js';
import { createArtifactsService } from '../../artifacts/testing/artifacts-service.fixture.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubProjectGitPort } from '../../workspace/testing/project-git.stub.js';
import type { ActiveDelegation } from '../models/active-delegation.model.js';
import { ActiveTurn } from '../models/active-turn.model.js';
import { DelegationControl } from '../models/delegation-control.model.js';
import { AgentToolSessionsService } from '../services/agent-tool-sessions.service.js';
import { AgentToolsConfigService } from '../services/agent-tools-config.service.js';
import { ConversationRuntimeService } from '../services/conversation-runtime.service.js';
import { StubAgentPortFactory } from '../testing/stub-agent-port-factory.js';
import { StubAgentPort } from '../testing/stub-agent.port.js';

import { UndoDirectChangeUseCase } from './undo-direct-change.use-case.js';


function setup(initial = [buildArtifact({ id: 'T-1', status: 'done', projectName: 'shop', directCommits: ['c1', 'c2'] })]) {
  const { service: artifacts } = createArtifactsService({ conversationId: 'c1', initial });
  const projectGit = new StubProjectGitPort();
  const runtime = new ConversationRuntimeService(
    new StubAgentPortFactory(),
    new AgentToolSessionsService(new AgentToolsConfigService(new StubRuntimeSettings())),
    new StubRuntimeSettings(),
  );
  const useCase = new UndoDirectChangeUseCase(artifacts, projectGit, runtime);
  return { useCase, artifacts, projectGit, runtime };
}

describe('UndoDirectChangeUseCase', () => {
  it('should undo a done direct change in one atomic update clearing directCommits and claim', async () => {
    const { useCase, artifacts, projectGit } = setup();

    const result = await useCase.execute({ conversationId: 'c1', taskId: 'T-1' });

    expect(result).toEqual({ ok: true, projectName: 'shop', commitCount: 2, discardedChanges: false });
    expect(projectGit.revertCalls).toEqual([{ projectName: 'shop', commits: ['c1', 'c2'] }]);
    const task = await artifacts.get('c1', 'T-1');
    expect(task?.status).toBe('cancelled');
    expect(task?.directCommits).toEqual([]);
    expect(task?.directClaim).toBeNull();
    expect(task?.history.at(-1)?.text).toBe('reverted');
  });

  it('should undo the recorded commits of a done direct change that was moved into a feature', async () => {
    const { useCase, artifacts, projectGit } = setup([
      buildArtifact({ id: 'F-1', type: 'feature', status: 'in_progress' }),
      buildArtifact({ id: 'T-1', parentId: 'F-1', status: 'done', projectName: 'shop', directCommits: ['c1'] }),
    ]);

    await expect(useCase.execute({ conversationId: 'c1', taskId: 'T-1' })).resolves.toEqual({ ok: true, projectName: 'shop', commitCount: 1, discardedChanges: false });

    expect(projectGit.revertCalls).toEqual([{ projectName: 'shop', commits: ['c1'] }]);
    expect((await artifacts.get('c1', 'T-1'))?.status).toBe('cancelled');
  });

  it('should stash with a unique message by SHA, revert, drop by SHA, and release claim on a claimed task', async () => {
    const { useCase, artifacts, projectGit } = setup([
      buildArtifact({ id: 'T-1', status: 'in_progress', projectName: 'shop', directClaim: { baseHead: 'base' }, directCommits: ['c1'] }),
      buildArtifact({ id: 'T-2', status: 'in_progress', projectName: 'shop', directClaim: { baseHead: 'base' }, directCommits: [] }),
    ]);
    projectGit.state = { kind: 'ready', head: 'abcdef1234', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, dirty: true };
    projectGit.stashPushResult = 'stash1234567';

    const withCommits = await useCase.execute({ conversationId: 'c1', taskId: 'T-1' });
    expect(withCommits).toEqual({ ok: true, projectName: 'shop', commitCount: 1, discardedChanges: true });
    expect(projectGit.stashedMessages).toHaveLength(1);
    expect(projectGit.stashedMessages[0]?.projectName).toBe('shop');
    expect(projectGit.stashedMessages[0]?.message).toMatch(/^arc-undo-T-1-abcdef1-\d+$/);
    expect(projectGit.droppedStashes).toEqual([{ projectName: 'shop', stashSha: 'stash1234567' }]);
    expect(projectGit.poppedStashes).toEqual([]);
    expect(projectGit.revertCalls).toEqual([{ projectName: 'shop', commits: ['c1'] }]);
    expect((await artifacts.get('c1', 'T-1'))?.directClaim).toBeNull();

    projectGit.state = { kind: 'ready', head: 'h1', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, dirty: false };
    const cleanClaimed = await useCase.execute({ conversationId: 'c1', taskId: 'T-2' });
    expect(cleanClaimed).toEqual({ ok: true, projectName: 'shop', commitCount: 0, discardedChanges: false });
    expect((await artifacts.get('c1', 'T-2'))?.directClaim).toBeNull();
  });

  it('should keep claim and stash on post-revert update failure, and skip already-reverted commits on retry', async () => {
    const { useCase, artifacts, projectGit } = setup([buildArtifact({ id: 'T-1', status: 'done', projectName: 'shop', directCommits: ['c1', 'c2'] })]);

    rs.spyOn(artifacts, 'update').mockResolvedValueOnce({ ok: false, error: 'db busy' });
    const first = await useCase.execute({ conversationId: 'c1', taskId: 'T-1' });
    expect(first).toEqual({
      ok: false,
      error: 'The change for T-1 was undone in project "shop", but the board could not be updated (db busy). Retry undoing T-1 to finish updating the board.',
    });
    expect(projectGit.revertCalls).toEqual([{ projectName: 'shop', commits: ['c1', 'c2'] }]);
    // Claim taken by undo is kept so no other task runs while board update is pending
    expect((await artifacts.get('c1', 'T-1'))?.directClaim).not.toBeNull();

    // Retry: c1 and c2 are already reverted on HEAD -> skip revertCommits and complete board update
    projectGit.revertedCommits.add('c1');
    projectGit.revertedCommits.add('c2');
    const retry = await useCase.execute({ conversationId: 'c1', taskId: 'T-1' });
    expect(retry).toEqual({ ok: true, projectName: 'shop', commitCount: 0, discardedChanges: false });
    expect(projectGit.revertCalls).toHaveLength(1);
    const task = await artifacts.get('c1', 'T-1');
    expect(task?.status).toBe('cancelled');
    expect(task?.directCommits).toEqual([]);
    expect(task?.directClaim).toBeNull();
  });

  it('should pop stash on revert conflict, keep stash on post-revert update fail, and return ok with leftoverStash on drop fail', async () => {
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { useCase, artifacts, projectGit } = setup([buildArtifact({ id: 'T-1', status: 'in_progress', projectName: 'shop', directClaim: { baseHead: 'base' }, directCommits: ['c1'] })]);
    projectGit.state = { kind: 'ready', head: 'h1', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, dirty: true };
    projectGit.stashPushResult = 'stash1234567';
    projectGit.revertResult = { ok: false, error: 'CONFLICT in src/App.tsx' };

    const conflict = await useCase.execute({ conversationId: 'c1', taskId: 'T-1' });
    expect(conflict).toMatchObject({ ok: false, error: 'Could not revert T-1 cleanly: CONFLICT in src/App.tsx' });
    expect(projectGit.poppedStashes).toEqual([{ projectName: 'shop', stashSha: 'stash1234567' }]);
    expect(projectGit.droppedStashes).toEqual([]);
    expect((await artifacts.get('c1', 'T-1'))?.directClaim).toEqual({ baseHead: 'base' });

    projectGit.revertResult = { ok: true };
    rs.spyOn(artifacts, 'update').mockResolvedValueOnce({ ok: false, error: 'update failed' });
    const updateFail = await useCase.execute({ conversationId: 'c1', taskId: 'T-1' });
    expect(updateFail).toEqual({
      ok: false,
      error: 'The change for T-1 was undone in project "shop", but the board could not be updated (update failed). Retry undoing T-1 to finish updating the board. Uncommitted changes are preserved in git stash stash12.',
    });
    expect(projectGit.poppedStashes).toEqual([{ projectName: 'shop', stashSha: 'stash1234567' }]);

    projectGit.stashDropError = new Error('drop locked');
    const dropFail = await useCase.execute({ conversationId: 'c1', taskId: 'T-1' });
    expect(dropFail).toEqual({
      ok: true,
      projectName: 'shop',
      commitCount: 1,
      discardedChanges: true,
      leftoverStash: 'stash1234567',
    });
    expect(warn).toHaveBeenCalledWith('Failed to drop stash stash12 for T-1: drop locked');
    warn.mockRestore();
  });

  it('should log without masking if stashPop fails on throw, and guard deleted task or failed release in finally', async () => {
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { useCase, artifacts, projectGit } = setup([
      buildArtifact({ id: 'T-1', status: 'in_progress', projectName: 'shop', directClaim: { baseHead: 'base' }, directCommits: ['c1'] }),
      buildArtifact({ id: 'T-2', status: 'done', projectName: 'shop', directCommits: ['c2'] }),
    ]);
    projectGit.state = { kind: 'ready', head: 'h1', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, dirty: true };
    projectGit.stashPushResult = 'stash1234567';
    projectGit.stashPopError = new Error('pop failed');
    rs.spyOn(projectGit, 'revertCommits').mockRejectedValueOnce(new Error('boom'));

    await expect(useCase.execute({ conversationId: 'c1', taskId: 'T-1' })).rejects.toThrow('boom');
    expect(warn).toHaveBeenCalledWith('Failed to restore stash stash12 for T-1: pop failed');

    await artifacts.update('c1', 'T-1', { directClaim: null }, { kind: 'system' });
    projectGit.state = { kind: 'ready', head: 'h1', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, dirty: false };
    const origGet = artifacts.get.bind(artifacts);
    let getCount = 0;
    rs.spyOn(artifacts, 'get').mockImplementation(async (conv, id) => {
      getCount++;
      if (id === 'T-2' && getCount > 1) {
        return undefined;
      }
      return origGet(conv, id);
    });
    projectGit.revertResult = { ok: false, error: 'CONFLICT' };
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-2' })).toMatchObject({ ok: false, error: 'Could not revert T-2 cleanly: CONFLICT' });

    rs.restoreAllMocks();
    const warn2 = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await artifacts.update('c1', 'T-2', { directClaim: null }, { kind: 'system' });
    rs.spyOn(artifacts, 'update').mockRejectedValueOnce(new Error('db locked'));
    await useCase.execute({ conversationId: 'c1', taskId: 'T-2' });
    expect(warn2).toHaveBeenCalledWith('Failed to release undo claim for T-2: db locked');
    warn2.mockRestore();
  });

  it('should reject invalid targets, active delegations, git preflight failures, and claim conflicts', async () => {
    const { useCase, artifacts, projectGit, runtime } = setup([
      buildArtifact({ id: 'F-1', type: 'feature', status: 'done' }),
      buildArtifact({ id: 'T-2', parentId: 'F-1', status: 'done', projectName: 'shop', directCommits: [] }),
      buildArtifact({ id: 'T-3', status: 'cancelled', projectName: 'shop', directCommits: ['c1'] }),
      buildArtifact({ id: 'T-4', status: 'done', projectName: 'shop', directCommits: [] }),
      buildArtifact({ id: 'T-1', status: 'done', projectName: 'shop', directCommits: ['abc12345'] }),
      buildArtifact({ id: 'T-6', status: 'in_progress', projectName: 'shop', directClaim: { baseHead: 'base' } }),
    ]);

    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-99' })).toMatchObject({ ok: false, error: 'Unknown artifact "T-99".' });
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'F-1' })).toMatchObject({ ok: false, error: 'F-1 is a feature, not a task.' });
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-2' })).toMatchObject({ ok: false, error: 'T-2 has nothing to undo.' });
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-3' })).toMatchObject({ ok: false, error: 'T-3 is already cancelled.' });
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-4' })).toMatchObject({ ok: false, error: 'T-4 has nothing to undo.' });

    const port = new StubAgentPort();
    const active: ActiveDelegation = {
      delegationId: 'd-1',
      role: 'DEVELOPER',
      roleName: 'Developer Agent',
      agentInfo: { roleName: 'Developer Agent', agentName: 'stub' },
      projectName: 'shop',
      artifactId: 'T-9',
      summary: 'Working',
      taskSpec: 'Do work',
      cwd: '/mock/workspace/shop',
      startedAt: Date.now(),
      agentPort: port,
      turn: new ActiveTurn(port),
      control: new DelegationControl({ runId: 'd-1', summary: 'Working', contextSince: '2026-01-01T00:00:00.000Z' }),
      stop: async () => undefined,
    };
    runtime.registerDelegation('c2', active);
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-1' }))
      .toMatchObject({ ok: false, error: 'Cannot undo T-1 while T-9 is running in project "shop".' });

    const activeNoArtifact: ActiveDelegation = { ...active, artifactId: null };
    runtime.registerDelegation('c2', activeNoArtifact);
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-1' }))
      .toMatchObject({ ok: false, error: 'Cannot undo T-1 while DEVELOPER is running in project "shop".' });
    runtime.unregisterDelegation('c2', activeNoArtifact);

    projectGit.state = { kind: 'not_a_repo' };
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-1' }))
      .toMatchObject({ ok: false, error: 'Project folder "shop" is not a git repository, so T-1 cannot be undone.' });

    projectGit.state = { kind: 'ready', head: 'h1', branch: 'feat/x', defaultBranch: 'main', isOnDefaultBranch: false, dirty: false };
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-1' })).toEqual({
      ok: false,
      error: 'Project folder "shop" is on branch "feat/x" instead of its default branch "main", so T-1 cannot be undone.',
    });

    projectGit.state = { kind: 'ready', head: 'h1', branch: null, defaultBranch: null, isOnDefaultBranch: false, dirty: false };
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-1' })).toEqual({
      ok: false,
      error: 'Project folder "shop" is on detached HEAD instead of its default branch, so T-1 cannot be undone.',
    });

    projectGit.state = { kind: 'ready', head: null, branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, dirty: false };
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-1' })).toEqual({
      ok: false,
      error: 'Project folder "shop" has no commits yet, so T-1 cannot be undone.',
    });

    projectGit.state = { kind: 'ready', head: 'abc', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, dirty: true };
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-1' }))
      .toMatchObject({ ok: false, error: 'Project folder "shop" has uncommitted changes. Commit or discard them before undoing T-1.' });

    projectGit.state = { kind: 'ready', head: 'abc', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, dirty: false };
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-1' })).toEqual({
      ok: false,
      error: 'Cannot undo T-1 while T-6 holds project folder "shop".',
    });

    await artifacts.update('c1', 'T-6', { directClaim: null }, { kind: 'system' });
    projectGit.nonAncestors.add('abc12345');
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-1' })).toEqual({
      ok: false,
      error: 'Cannot undo T-1: commit abc1234 is no longer on the current branch history.',
    });

    projectGit.nonAncestors.clear();
    projectGit.mergeCommits.add('abc12345');
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-1' })).toEqual({
      ok: false,
      error: 'Cannot undo T-1 automatically because commit abc1234 is a merge commit.',
    });

    projectGit.mergeCommits.clear();
    rs.spyOn(artifacts, 'get').mockResolvedValueOnce({ ...buildArtifact({ id: 'T-1', status: 'done', directCommits: ['c1'] }), projectName: null });
    expect(await useCase.execute({ conversationId: 'c1', taskId: 'T-1' }))
      .toMatchObject({ ok: false, error: 'T-1 has no project.' });
  });
});
