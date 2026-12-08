import { StubUserPath } from '../../paths/testing/stub-user-path.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { StubRequirementCatalog } from '../testing/stub-requirement-catalog.js';

import { CheckRequirementsUseCase } from './check-requirements.use-case.js';


describe('CheckRequirementsUseCase', () => {
  let fileSystem: StubFileSystem;
  let userPath: StubUserPath;
  const useCaseOn = (platform: NodeJS.Platform) => new CheckRequirementsUseCase(fileSystem, userPath, new StubRequirementCatalog(platform));
  let useCase: CheckRequirementsUseCase;

  beforeEach(() => {
    fileSystem = new StubFileSystem();
    userPath = new StubUserPath();
    useCase = useCaseOn('linux');
  });

  it('should offer no install to a page on another device', async () => {
    expect(await useCaseOn('darwin').execute({ onServerMachine: false })).toMatchObject({ git: { ok: false }, installable: [] });
  });

  it('should report git as ok, offering no install, when it is on the PATH', async () => {
    fileSystem.addBinary('git');

    expect(await useCase.execute({ onServerMachine: true })).toEqual({ git: { ok: true }, installable: [] });
    expect(userPath.refreshes).toBe(0);
    expect(userPath.settles).toBe(1);
  });

  it('should offer the Xcode Command Line Tools on macOS when git is missing', async () => {
    expect(await useCaseOn('darwin').execute({ onServerMachine: true })).toEqual({
      git: { ok: false, hint: 'Git comes with the Xcode Command Line Tools.', code: 'requirement.gitWithXcode' },
      installable: ['xcode-clt'],
    });
  });

  it('should only say what to install elsewhere, in a hint the web app translates', async () => {
    const windows = await useCaseOn('win32').execute({ onServerMachine: true });
    expect(windows.git).toMatchObject({ code: 'requirement.gitForWindows', params: { url: 'https://git-scm.com/download/win' } });
    expect(windows.installable).toEqual([]);

    const linux = await useCase.execute({ onServerMachine: true });
    expect(linux.git).toMatchObject({ code: 'requirement.gitWithPackageManager' });
    expect(linux.installable).toEqual([]);
  });

  it('should read the PATH again on refresh, so a git installed meanwhile is found', async () => {
    expect((await useCase.execute({ onServerMachine: true })).git.ok).toBe(false);
    fileSystem.addBinary('git');

    expect((await useCase.execute({ refresh: true, onServerMachine: true })).git.ok).toBe(true);
    expect(userPath.refreshes).toBe(1);
  });
});
