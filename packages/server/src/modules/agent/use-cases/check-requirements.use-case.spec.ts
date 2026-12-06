import { StubUserPath } from '../../paths/testing/stub-user-path.js';
import { StubFileSystem } from '../testing/stub-file-system.port.js';

import { CheckRequirementsUseCase } from './check-requirements.use-case.js';


describe('CheckRequirementsUseCase', () => {
  let fileSystem: StubFileSystem;
  let userPath: StubUserPath;
  let useCase: CheckRequirementsUseCase;

  beforeEach(() => {
    fileSystem = new StubFileSystem();
    userPath = new StubUserPath();
    useCase = new CheckRequirementsUseCase(fileSystem, userPath);
  });

  it('should report git as ok, offering no install, when it is on the PATH', async () => {
    fileSystem.addBinary('git');

    expect(await useCase.execute()).toEqual({ git: { ok: true }, installable: [] });
    expect(userPath.refreshes).toBe(0);
    expect(userPath.settles).toBe(1);
  });

  it('should offer the Xcode Command Line Tools on macOS when git is missing', async () => {
    useCase.platform = 'darwin';

    expect(await useCase.execute()).toEqual({
      git: { ok: false, hint: 'Git comes with the Xcode Command Line Tools.' },
      installable: ['xcode-clt'],
    });
  });

  it('should only say what to install elsewhere', async () => {
    useCase.platform = 'win32';
    const windows = await useCase.execute();
    expect(windows.git.hint).toContain('Git for Windows');
    expect(windows.installable).toEqual([]);

    useCase.platform = 'linux';
    expect((await useCase.execute()).git.hint).toContain('package manager');
  });

  it('should read the PATH again on refresh, so a git installed meanwhile is found', async () => {
    expect((await useCase.execute()).git.ok).toBe(false);
    fileSystem.addBinary('git');

    expect((await useCase.execute({ refresh: true })).git.ok).toBe(true);
    expect(userPath.refreshes).toBe(1);
  });
});
