import { afterEach, beforeEach, describe, expect, it } from '@rstest/core';

import type { ArtifactActor } from '../../artifacts/models/artifact.model.js';
import type { ArtifactsService } from '../../artifacts/services/artifacts.service.js';
import { buildArtifact } from '../../artifacts/testing/artifact.fixture.js';
import { createArtifactsService } from '../../artifacts/testing/artifacts-service.fixture.js';
import { StubTaskFoldersPort } from '../../workspace/testing/stub-task-folders.port.js';

import { ReleaseTaskFoldersUseCase } from './release-task-folders.use-case.js';


const CONVERSATION = 'conv-1';
const USER: ArtifactActor = { kind: 'user', channel: 'web' };

describe('ReleaseTaskFoldersUseCase', () => {
  let artifacts: ArtifactsService;
  let taskFolders: StubTaskFoldersPort;
  let useCase: ReleaseTaskFoldersUseCase;

  beforeEach(() => {
    ({ service: artifacts } = createArtifactsService({
      conversationId: CONVERSATION,
      initial: [buildArtifact({ id: 'T-1', status: 'in_review' }), buildArtifact({ id: 'F-1', type: 'feature', projectNames: ['shop'], projectName: null })],
    }));
    taskFolders = new StubTaskFoldersPort();
    taskFolders.existing.add(taskFolders.resolvePath(CONVERSATION, 'T-1'));
    useCase = new ReleaseTaskFoldersUseCase(artifacts, taskFolders);
    useCase.onModuleInit();
  });

  afterEach(() => {
    useCase.onModuleDestroy();
  });

  it.each(['done', 'cancelled'] as const)('should release the folder of a task once it is %s', async (status) => {
    await artifacts.update(CONVERSATION, 'T-1', { status }, USER);
    await useCase.settled();

    expect(taskFolders.released).toEqual(['conv-1/T-1']);
  });

  it('should release the folder of a task removed from the board', async () => {
    await artifacts.remove(CONVERSATION, 'T-1', USER);
    await useCase.settled();

    expect(taskFolders.released).toEqual(['conv-1/T-1']);
  });

  it('should leave the folder of a task that is still open, of a feature, and of a task an agent holds', async () => {
    await artifacts.update(CONVERSATION, 'T-1', { status: 'changes_requested' }, USER);
    await artifacts.update(CONVERSATION, 'F-1', { status: 'done' }, USER);
    await artifacts.assign(CONVERSATION, 'T-1', { role: 'DEVELOPER', roleName: 'Developer Agent', delegationId: 'd-1' });
    await artifacts.update(CONVERSATION, 'T-1', { status: 'done' }, USER);
    await useCase.settled();

    expect(taskFolders.released).toEqual([]);
  });

  it('should release the folder of a task once the agent holding it lets go', async () => {
    await artifacts.assign(CONVERSATION, 'T-1', { role: 'DEVELOPER', roleName: 'Developer Agent', delegationId: 'd-1' });
    await artifacts.update(CONVERSATION, 'T-1', { status: 'done' }, USER);
    await artifacts.release(CONVERSATION, 'T-1', 'd-1', 'finished');
    await useCase.settled();

    expect(taskFolders.released).toEqual(['conv-1/T-1']);
  });

  it('should keep going when a folder cannot be released', async () => {
    taskFolders.failRelease = new Error('lock timed out');

    await artifacts.update(CONVERSATION, 'T-1', { status: 'done' }, USER);
    await useCase.settled();

    expect(taskFolders.released).toEqual([]);
  });

  it('should release the folder again on a later change of the task, which retries what stayed', async () => {
    taskFolders.releaseResult = { released: false, kept: ['.: contains modified or untracked files'], deletedBranches: [] };
    await artifacts.update(CONVERSATION, 'T-1', { status: 'done' }, USER);
    taskFolders.releaseResult = { released: true, kept: [], deletedBranches: ['feat/t-1-login'] };

    await artifacts.comment(CONVERSATION, 'T-1', 'Cleaned up.', USER);
    await useCase.settled();

    expect(taskFolders.released).toEqual(['conv-1/T-1', 'conv-1/T-1']);
  });

  it('should stop listening when the module is destroyed', async () => {
    useCase.onModuleDestroy();

    await artifacts.update(CONVERSATION, 'T-1', { status: 'done' }, USER);
    await useCase.settled();

    expect(taskFolders.released).toEqual([]);
  });

  it('should decide release by whether the task folder exists, regardless of lane', async () => {
    taskFolders.existing.clear();
    await artifacts.update(CONVERSATION, 'T-1', { status: 'done' }, USER);
    await useCase.settled();
    expect(taskFolders.released).toEqual([]);

    taskFolders.existing.add(taskFolders.resolvePath(CONVERSATION, 'T-1'));
    await artifacts.update(CONVERSATION, 'T-1', { status: 'ready' }, USER);
    await artifacts.update(CONVERSATION, 'T-1', { lane: 'quick' }, USER);
    await artifacts.update(CONVERSATION, 'T-1', { status: 'done' }, USER);
    await useCase.settled();

    expect(taskFolders.released).toEqual(['conv-1/T-1']);
  });
});
