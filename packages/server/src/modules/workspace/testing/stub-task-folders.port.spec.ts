import { describe, expect, it } from '@rstest/core';

import { StubTaskFoldersPort } from './stub-task-folders.port.js';


describe('StubTaskFoldersPort', () => {
  const request = { conversationId: 'c1', name: 'T-1', projectName: 'shop', branch: 'feat/t-1' };

  it('should know the repositories of the projects it was given, and none otherwise', async () => {
    const port = new StubTaskFoldersPort();
    port.repositories.shop = ['.', 'repositories/api'];

    await expect(port.listRepositories('shop')).resolves.toEqual(['.', 'repositories/api']);
    await expect(port.listRepositories('docs')).resolves.toEqual([]);
  });

  it('should record the folders it prepares and report them as existing', async () => {
    const port = new StubTaskFoldersPort();
    port.repositories.shop = ['.'];
    port.setupFailures = ['setup failed'];

    await expect(port.prepare(request)).resolves.toEqual({ path: '/workspaces/.worktrees/c1/T-1', branch: 'feat/t-1', repositories: ['.'], setupFailures: ['setup failed'] });
    await expect(port.exists('c1', 'T-1')).resolves.toBe(true);
    await expect(port.exists('c1', 'T-2')).resolves.toBe(false);
    expect(port.prepared).toEqual([request]);
  });

  it('should prepare the one repository an extension names', async () => {
    const port = new StubTaskFoldersPort();

    await expect(port.extend(request, 'repositories/web')).resolves.toMatchObject({ repositories: ['repositories/web'] });
    expect(port.extended).toEqual([{ request, repository: 'repositories/web' }]);
  });

  it('should fail the next preparation and the next release once each', async () => {
    const port = new StubTaskFoldersPort();
    port.failPrepare = new Error('no');
    port.failRelease = new Error('no');

    await expect(port.prepare(request)).rejects.toThrow('no');
    await expect(port.prepare(request)).resolves.toMatchObject({ branch: 'feat/t-1' });
    await expect(port.release('c1', 'T-1')).rejects.toThrow('no');
    await expect(port.release('c1', 'T-1')).resolves.toEqual({ released: true, kept: [], deletedBranches: [] });
    expect(port.released).toEqual(['c1/T-1']);
  });
});
