import { describe, expect, it } from '@rstest/core';

import { StubWorkspacePort } from './stub-workspace.port.js';


describe('StubWorkspacePort', () => {
  it('should record the directories it ensures and report only the missing ones as absent', async () => {
    const port = new StubWorkspacePort();
    port.missingDirectories.add('/workspaces/gone');

    await port.ensureDirectory('/workspaces/new');

    expect(port.ensuredDirectories).toEqual(['/workspaces/new']);
    await expect(port.directoryExists('/workspaces/gone')).resolves.toBe(false);
    await expect(port.directoryExists('/workspaces/new')).resolves.toBe(true);
  });
});
