import { describe, expect, it } from '@rstest/core';

import { AgentRegistryService } from '../../agent-definitions/services/agent-registry.service.js';
import { buildArtifact } from '../../artifacts/testing/artifact.fixture.js';
import { createArtifactsService } from '../../artifacts/testing/artifacts-service.fixture.js';
import { StubProjectGitPort } from '../../workspace/testing/project-git.stub.js';

import { QuickLaneService } from './quick-lane.service.js';


function setup(initial = [buildArtifact({ id: 'T-1', lane: 'quick', status: 'ready', projectName: 'shop' })]) {
  const { service: artifacts } = createArtifactsService({ conversationId: 'c1', initial });
  const projectGit = new StubProjectGitPort();
  const agentRegistry = new AgentRegistryService();
  const service = new QuickLaneService(artifacts, projectGit, agentRegistry);
  return { service, artifacts, projectGit, agentRegistry };
}

describe('QuickLaneService', () => {
  it('should preflight without claiming, and atomically claim on begin across conversations', async () => {
    const { service, artifacts, projectGit } = setup([buildArtifact({ id: 'T-1', lane: 'quick', status: 'ready', projectName: 'shop' })]);
    await artifacts.create('c2', { type: 'task', title: 'Other', lane: 'quick', projectName: 'shop' }, { kind: 'system' });
    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: 'head-1', dirty: false };

    expect(await service.preflight('c1', 'T-1', 'shop')).toEqual({ ok: true });
    expect((await artifacts.get('c1', 'T-1'))?.quickClaim).toBeNull();

    const first = await service.begin('c1', 'T-1', 'shop', 'DEVELOPER');
    expect(first).toEqual({
      ok: true,
      start: { projectName: 'shop', conversationId: 'c1', taskId: 'T-1', role: 'DEVELOPER', branch: 'main', baseHead: 'head-1' },
    });

    expect(await service.preflight('c1', 'T-1', 'shop')).toEqual({ ok: true });
    expect(await service.preflight('c2', 'T-1', 'shop')).toEqual({
      ok: false,
      reason: 'Another quick task (T-1) already holds project folder "shop": only one quick task may run in a project folder at a time. Wait for it to finish or undo it before delegating T-1.',
    });

    const second = await service.begin('c2', 'T-1', 'shop', 'DEVELOPER');
    expect(second).toEqual({
      ok: false,
      reason: 'Another quick task (T-1) already holds project folder "shop": only one quick task may run in a project folder at a time. Wait for it to finish or undo it before delegating T-1.',
    });
  });

  it('should validate git state on preflight and begin', async () => {
    const { service, projectGit } = setup();

    projectGit.state = { kind: 'not_a_repo' };
    expect(await service.preflight('c1', 'T-1', 'shop')).toEqual({
      ok: false,
      reason: 'Project folder "shop" is not a git repository, so T-1 cannot run in the quick lane.',
    });
    expect(await service.begin('c1', 'T-1', 'shop', 'DEVELOPER')).toEqual({
      ok: false,
      reason: 'Project folder "shop" is not a git repository, so T-1 cannot run in the quick lane.',
    });

    projectGit.state = { kind: 'ready', branch: 'feat/x', defaultBranch: 'main', isOnDefaultBranch: false, head: 'h1', dirty: false };
    expect(await service.begin('c1', 'T-1', 'shop', 'DEVELOPER')).toEqual({
      ok: false,
      reason: 'Project folder "shop" is on branch "feat/x" instead of its default branch "main", so T-1 cannot run in the quick lane.',
    });

    projectGit.state = { kind: 'ready', branch: null, defaultBranch: null, isOnDefaultBranch: false, head: 'h1', dirty: false };
    expect(await service.begin('c1', 'T-1', 'shop', 'DEVELOPER')).toEqual({
      ok: false,
      reason: 'Project folder "shop" is on detached HEAD instead of its default branch, so T-1 cannot run in the quick lane.',
    });

    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: null, dirty: false };
    expect(await service.begin('c1', 'T-1', 'shop', 'DEVELOPER')).toEqual({
      ok: false,
      reason: 'Project folder "shop" has no commits yet, so T-1 cannot run in the quick lane.',
    });

    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: 'h1', dirty: true };
    expect(await service.begin('c1', 'T-1', 'shop', 'DEVELOPER')).toEqual({
      ok: false,
      reason: 'Project folder "shop" has uncommitted changes, so quick task T-1 cannot start there. Commit or discard those changes first.',
    });
  });

  it('should accept dirty tree and keep baseHead when the same task already holds the claim', async () => {
    const { service, artifacts, projectGit } = setup([buildArtifact({ id: 'T-1', lane: 'quick', status: 'in_progress', projectName: 'shop', quickClaim: { baseHead: 'base-1' } })]);
    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: 'head-2', dirty: true };

    const result = await service.begin('c1', 'T-1', 'shop', 'DEVELOPER');

    expect(result).toEqual({
      ok: true,
      start: { projectName: 'shop', conversationId: 'c1', taskId: 'T-1', role: 'DEVELOPER', branch: 'main', baseHead: 'base-1' },
    });
    expect((await artifacts.get('c1', 'T-1'))?.quickClaim).toEqual({ baseHead: 'base-1' });
  });

  it('should record cumulative commits and release claim on clean DONE, and release on clean TOO_BIG', async () => {
    const { service, artifacts, projectGit } = setup();
    const first = await service.begin('c1', 'T-1', 'shop', 'DEVELOPER');
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }

    projectGit.commitsByProject.set('shop', ['c1', 'c2']);
    expect(await service.settle(first.start, { outcome: 'finished', rawVerdict: 'DONE' })).toEqual({
      effectiveVerdict: 'DONE',
    });
    const afterDone = await artifacts.get('c1', 'T-1');
    expect(afterDone?.quickCommits).toEqual(['c1', 'c2']);
    expect(afterDone?.quickClaim).toBeNull();

    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: 'h2', dirty: false };
    const followUp = await service.begin('c1', 'T-1', 'shop', 'DEVELOPER');
    expect(followUp.ok).toBe(true);
    if (!followUp.ok) {
      return;
    }
    projectGit.commitsByProject.set('shop', ['c3']);
    expect(await service.settle(followUp.start, { outcome: 'finished', rawVerdict: 'DONE' })).toEqual({
      effectiveVerdict: 'DONE',
    });
    expect((await artifacts.get('c1', 'T-1'))?.quickCommits).toEqual(['c1', 'c2', 'c3']);

    await artifacts.update('c1', 'T-1', { quickCommits: [] }, { kind: 'system' });
    const third = await service.begin('c1', 'T-1', 'shop', 'DEVELOPER');
    expect(third.ok).toBe(true);
    if (!third.ok) {
      return;
    }
    projectGit.commitsByProject.set('shop', []);
    expect(await service.settle(third.start, { outcome: 'finished', rawVerdict: 'TOO_BIG' })).toEqual({
      effectiveVerdict: 'TOO_BIG',
    });
    expect((await artifacts.get('c1', 'T-1'))?.quickClaim).toBeNull();
  });

  it('should force explicit incomplete verdict and keep claim on dirty tree, wrong branch, git error, or TOO_BIG with commits', async () => {
    const { service, artifacts, projectGit } = setup();
    const begin = await service.begin('c1', 'T-1', 'shop', 'DEVELOPER');
    expect(begin.ok).toBe(true);
    if (!begin.ok) {
      return;
    }

    for (const outcome of ['finished', 'cancelled', 'stopped', 'failed', 'replaced'] as const) {
      projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: 'h1', dirty: true };
      const res = await service.settle(begin.start, { outcome, rawVerdict: outcome === 'finished' ? 'DONE' : undefined });
      expect(res.effectiveVerdict).toBe('INCOMPLETE');
      expect(res.issue).toEqual({ kind: 'uncommitted_changes', projectName: 'shop' });
      expect((await artifacts.get('c1', 'T-1'))?.quickClaim).not.toBeNull();
    }

    projectGit.state = { kind: 'ready', branch: 'other', defaultBranch: 'main', isOnDefaultBranch: false, head: 'h1', dirty: false };
    const branchRes = await service.settle(begin.start, { outcome: 'finished', rawVerdict: 'DONE' });
    expect(branchRes.effectiveVerdict).toBe('INCOMPLETE');
    expect(branchRes.issue).toEqual({ kind: 'wrong_branch', projectName: 'shop', expectedBranch: 'main', actualBranch: 'other' });

    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: 'h1', dirty: false };
    projectGit.listCommitsError = new Error('git log failed');
    const errRes = await service.settle(begin.start, { outcome: 'finished', rawVerdict: 'DONE' });
    expect(errRes.effectiveVerdict).toBe('INCOMPLETE');
    expect(errRes.issue).toEqual({ kind: 'git_error', projectName: 'shop', message: 'git log failed' });

    projectGit.listCommitsError = undefined;
    projectGit.commitsByProject.set('shop', ['c1']);
    const tooBigWithCommits = await service.settle(begin.start, { outcome: 'finished', rawVerdict: 'TOO_BIG' });
    expect(tooBigWithCommits.effectiveVerdict).toBe('INCOMPLETE');
    expect(tooBigWithCommits.issue).toEqual({ kind: 'commits_remaining', projectName: 'shop' });
    expect((await artifacts.get('c1', 'T-1'))?.quickClaim).not.toBeNull();

    projectGit.commitsByProject.set('shop', []);
    expect(await service.settle(begin.start, { outcome: 'finished', rawVerdict: 'INCOMPLETE' })).toEqual({
      effectiveVerdict: 'INCOMPLETE',
    });
    expect(await service.settle(begin.start, { outcome: 'cancelled' })).toEqual({});
    expect((await artifacts.get('c1', 'T-1'))?.quickClaim).not.toBeNull();
  });
});
