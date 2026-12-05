import { describe, expect, it } from '@rstest/core';

import { StubTaskFoldersPort } from '../../workspace/testing/stub-task-folders.port.js';
import { buildArtifact } from '../testing/artifact.fixture.js';

import { TaskFlowService } from './task-flow.service.js';


function setup() {
  const taskFolders = new StubTaskFoldersPort();
  return { flow: new TaskFlowService(taskFolders), taskFolders };
}

describe('TaskFlowService', () => {
  it('should run a standalone task with a project and no branch, pull request or task folder directly', async () => {
    const { flow } = setup();

    await expect(flow.flowOf('c1', buildArtifact({ id: 'T-1', parentId: null, projectName: 'shop' }))).resolves.toBe('direct');
  });

  it('should run features, tasks inside a feature and tasks without a project in the full flow', async () => {
    const { flow } = setup();

    await expect(flow.flowOf('c1', buildArtifact({ id: 'F-1', type: 'feature', parentId: null }))).resolves.toBe('full');
    await expect(flow.flowOf('c1', buildArtifact({ id: 'T-1', parentId: 'F-1', projectName: 'shop' }))).resolves.toBe('full');
    await expect(flow.flowOf('c1', { ...buildArtifact({ id: 'T-2', parentId: null }), projectName: null })).resolves.toBe('full');
  });

  it('should keep a standalone task that already has a branch, a pull request or a task folder in the full flow', async () => {
    const { flow, taskFolders } = setup();
    const link = { url: 'https://x/pull/1', repository: '.', state: 'open', addedAt: '2026-01-01T00:00:00.000Z' } as const;

    await expect(flow.flowOf('c1', buildArtifact({ id: 'T-1', parentId: null, projectName: 'shop', branch: 'feat/old' }))).resolves.toBe('full');
    await expect(flow.flowOf('c1', buildArtifact({ id: 'T-2', parentId: null, projectName: 'shop', pullRequests: [link] }))).resolves.toBe('full');
    taskFolders.existing.add(taskFolders.resolvePath('c1', 'T-3'));
    await expect(flow.flowOf('c1', buildArtifact({ id: 'T-3', parentId: null, projectName: 'shop' }))).resolves.toBe('full');
  });

  it('should resolve the flow of every artifact of a board by id', async () => {
    const { flow } = setup();

    const flows = await flow.flowsOf('c1', [
      buildArtifact({ id: 'F-1', type: 'feature', parentId: null }),
      buildArtifact({ id: 'T-1', parentId: null, projectName: 'shop' }),
    ]);

    expect([...flows]).toEqual([['F-1', 'full'], ['T-1', 'direct']]);
  });
});
