import { resolveFromRepositoryRoot } from '../../../repository-root.util.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';

import { WorkspaceDirectoryService } from './workspace-directory.service.js';


describe('WorkspaceDirectoryService', () => {
  const directory = (workspaceDir: string) => new WorkspaceDirectoryService(new StubRuntimeSettings({ WORKSPACE_DIR: workspaceDir }));

  it('should use WORKSPACE_DIR', () => {
    expect(directory(' /env/workspaces ').resolve()).toBe('/env/workspaces');
  });

  it('should resolve a relative WORKSPACE_DIR from the repository root', () => {
    expect(directory('./my-workspaces').resolve()).toBe(resolveFromRepositoryRoot('my-workspaces'));
  });

  it.each([['blank', '   '], ['empty', '']])('should fall back to the workspaces folder at the repository root when WORKSPACE_DIR is %s', (_case, value) => {
    expect(directory(value).resolve()).toBe(resolveFromRepositoryRoot('workspaces'));
  });
});
