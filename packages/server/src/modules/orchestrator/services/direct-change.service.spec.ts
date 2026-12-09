import { describe, expect, it } from '@rstest/core';

import { AgentRegistryService } from '../../agent-definitions/services/agent-registry.service.js';
import { buildArtifact } from '../../artifacts/testing/artifact.fixture.js';
import { createArtifactsService } from '../../artifacts/testing/artifacts-service.fixture.js';
import { StubPreviewReloadNotifierPort } from '../../preview/testing/stub-preview-ports.js';
import { StubProjectGitPort } from '../../workspace/testing/project-git.stub.js';

import { DirectChangeService } from './direct-change.service.js';


function setup(initial = [buildArtifact({ id: 'T-1', status: 'ready', projectName: 'shop' })]) {
  const { service: artifacts } = createArtifactsService({ conversationId: 'c1', initial });
  const projectGit = new StubProjectGitPort();
  const agentRegistry = new AgentRegistryService();
  const previewReload = new StubPreviewReloadNotifierPort();
  const service = new DirectChangeService(artifacts, projectGit, agentRegistry, previewReload);
  return { service, artifacts, projectGit, agentRegistry, previewReload };
}

describe('DirectChangeService', () => {
  it('should preflight without claiming, and atomically claim on begin across conversations', async () => {
    const { service, artifacts, projectGit } = setup([buildArtifact({ id: 'T-1', status: 'ready', projectName: 'shop' })]);
    await artifacts.create('c2', { type: 'task', title: 'Other', projectName: 'shop' }, { kind: 'system' });
    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: 'head-1', dirty: false };

    expect(await service.preflight('c1', 'T-1', 'shop')).toEqual({ ok: true });
    expect((await artifacts.get('c1', 'T-1'))?.directClaim).toBeNull();

    const first = await service.begin('c1', 'T-1', 'shop', 'DEVELOPER');
    expect(first).toEqual({
      ok: true,
      start: { projectName: 'shop', conversationId: 'c1', taskId: 'T-1', role: 'DEVELOPER', branch: 'main', baseHead: 'head-1' },
    });

    expect(await service.preflight('c1', 'T-1', 'shop')).toEqual({ ok: true });
    expect(await service.preflight('c2', 'T-1', 'shop')).toEqual({
      ok: false,
      reason: 'Another direct change (T-1) already holds project folder "shop": only one direct change may run in a project folder at a time. Wait for it to finish or undo it before delegating T-1.',
    });

    const second = await service.begin('c2', 'T-1', 'shop', 'DEVELOPER');
    expect(second).toEqual({
      ok: false,
      reason: 'Another direct change (T-1) already holds project folder "shop": only one direct change may run in a project folder at a time. Wait for it to finish or undo it before delegating T-1.',
    });
  });

  it('should validate git state on preflight and begin', async () => {
    const { service, projectGit } = setup();

    projectGit.state = { kind: 'git_missing' };
    expect(await service.preflight('c1', 'T-1', 'shop')).toEqual({
      ok: false,
      reason: 'Git is not installed on the computer that runs ARC, so T-1 cannot run as a direct change. Settings › General says how to install it.',
    });

    projectGit.state = { kind: 'not_a_repo' };
    expect(await service.preflight('c1', 'T-1', 'shop')).toEqual({
      ok: false,
      reason: 'Project folder "shop" is not a git repository, so T-1 cannot run as a direct change.',
    });
    expect(await service.begin('c1', 'T-1', 'shop', 'DEVELOPER')).toEqual({
      ok: false,
      reason: 'Project folder "shop" is not a git repository, so T-1 cannot run as a direct change.',
    });

    projectGit.state = { kind: 'ready', branch: 'feat/x', defaultBranch: 'main', isOnDefaultBranch: false, head: 'h1', dirty: false };
    expect(await service.begin('c1', 'T-1', 'shop', 'DEVELOPER')).toEqual({
      ok: false,
      reason: 'Project folder "shop" is on branch "feat/x" instead of its default branch "main", so T-1 cannot run as a direct change.',
    });

    projectGit.state = { kind: 'ready', branch: null, defaultBranch: null, isOnDefaultBranch: false, head: 'h1', dirty: false };
    expect(await service.begin('c1', 'T-1', 'shop', 'DEVELOPER')).toEqual({
      ok: false,
      reason: 'Project folder "shop" is on detached HEAD instead of its default branch, so T-1 cannot run as a direct change.',
    });

    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: null, dirty: false };
    expect(await service.begin('c1', 'T-1', 'shop', 'DEVELOPER')).toEqual({
      ok: false,
      reason: 'Project folder "shop" has no commits yet, so T-1 cannot run as a direct change.',
    });

    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: 'h1', dirty: true };
    expect(await service.begin('c1', 'T-1', 'shop', 'DEVELOPER')).toEqual({
      ok: false,
      reason: 'Project folder "shop" has uncommitted changes, so direct change T-1 cannot start there. Commit or discard those changes first.',
    });
  });

  it('should accept dirty tree and keep baseHead when the same task already holds the claim', async () => {
    const { service, artifacts, projectGit } = setup([buildArtifact({ id: 'T-1', status: 'in_progress', projectName: 'shop', directClaim: { baseHead: 'base-1' } })]);
    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: 'head-2', dirty: true };

    const result = await service.begin('c1', 'T-1', 'shop', 'DEVELOPER');

    expect(result).toEqual({
      ok: true,
      start: { projectName: 'shop', conversationId: 'c1', taskId: 'T-1', role: 'DEVELOPER', branch: 'main', baseHead: 'base-1' },
    });
    expect((await artifacts.get('c1', 'T-1'))?.directClaim).toEqual({ baseHead: 'base-1' });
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
    expect(afterDone?.directCommits).toEqual(['c1', 'c2']);
    expect(afterDone?.directClaim).toBeNull();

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
    expect((await artifacts.get('c1', 'T-1'))?.directCommits).toEqual(['c1', 'c2', 'c3']);

    await artifacts.update('c1', 'T-1', { directCommits: [] }, { kind: 'system' });
    const third = await service.begin('c1', 'T-1', 'shop', 'DEVELOPER');
    expect(third.ok).toBe(true);
    if (!third.ok) {
      return;
    }
    projectGit.commitsByProject.set('shop', []);
    expect(await service.settle(third.start, { outcome: 'finished', rawVerdict: 'TOO_BIG' })).toEqual({
      effectiveVerdict: 'TOO_BIG',
    });
    expect((await artifacts.get('c1', 'T-1'))?.directClaim).toBeNull();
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
      expect((await artifacts.get('c1', 'T-1'))?.directClaim).not.toBeNull();
    }

    projectGit.state = { kind: 'ready', branch: 'other', defaultBranch: 'main', isOnDefaultBranch: false, head: 'h1', dirty: false };
    const branchRes = await service.settle(begin.start, { outcome: 'finished', rawVerdict: 'DONE' });
    expect(branchRes.effectiveVerdict).toBe('INCOMPLETE');
    expect(branchRes.issue).toEqual({ kind: 'wrong_branch', projectName: 'shop', expectedBranch: 'main', actualBranch: 'other' });

    for (const kind of ['git_missing', 'not_a_repo'] as const) {
      projectGit.state = { kind };
      const gitRes = await service.settle(begin.start, { outcome: 'finished', rawVerdict: 'DONE' });
      expect(gitRes.effectiveVerdict).toBe('INCOMPLETE');
      expect(gitRes.issue).toEqual({ kind, projectName: 'shop' });
    }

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
    expect((await artifacts.get('c1', 'T-1'))?.directClaim).not.toBeNull();

    projectGit.commitsByProject.set('shop', []);
    expect(await service.settle(begin.start, { outcome: 'finished', rawVerdict: 'INCOMPLETE' })).toEqual({
      effectiveVerdict: 'INCOMPLETE',
    });
    expect(await service.settle(begin.start, { outcome: 'cancelled' })).toEqual({});
    expect((await artifacts.get('c1', 'T-1'))?.directClaim).not.toBeNull();
  });

  it('should notify preview reload only when a direct-change run settles cleanly as DONE', async () => {
    const { service, projectGit, previewReload } = setup();
    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: 'h1', dirty: false };
    const begun = await service.begin('c1', 'T-1', 'shop', 'DEVELOPER');
    if (!begun.ok) {
      throw new Error(begun.reason);
    }

    projectGit.commitsByProject.set('shop', ['c1']);
    await service.settle(begun.start, { outcome: 'finished', rawVerdict: 'DONE' });
    expect(previewReload.events).toEqual([{ project: 'shop' }]);

    previewReload.events.length = 0;
    const begunRetreat = await service.begin('c1', 'T-1', 'shop', 'DEVELOPER');
    if (!begunRetreat.ok) {
      throw new Error(begunRetreat.reason);
    }
    projectGit.commitsByProject.set('shop', []);
    await service.settle(begunRetreat.start, { outcome: 'finished', rawVerdict: 'TOO_BIG' });
    await service.settle(begunRetreat.start, { outcome: 'cancelled' });
    projectGit.state = { kind: 'ready', branch: 'main', defaultBranch: 'main', isOnDefaultBranch: true, head: 'h1', dirty: true };
    await service.settle(begunRetreat.start, { outcome: 'finished', rawVerdict: 'DONE' });
    expect(previewReload.events).toEqual([]);
  });
});
