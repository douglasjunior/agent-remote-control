import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { StubUserPath } from '../../paths/testing/stub-user-path.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { StubGitAvailability } from '../testing/stub-git-availability.js';
import { StubRequirementCatalog } from '../testing/stub-requirement-catalog.js';

import { CheckRequirementsUseCase } from './check-requirements.use-case.js';


describe('CheckRequirementsUseCase', () => {
  let fileSystem: StubFileSystem;
  let userPath: StubUserPath;
  let runner: StubProcessRunner;
  let git: StubGitAvailability;
  const useCaseOn = (platform: NodeJS.Platform) => new CheckRequirementsUseCase(fileSystem, userPath, runner, git, new StubRequirementCatalog(platform));
  let useCase: CheckRequirementsUseCase;

  beforeEach(() => {
    fileSystem = new StubFileSystem();
    userPath = new StubUserPath();
    runner = new StubProcessRunner();
    git = new StubGitAvailability(false);
    runner.runResult = async () => ({ exitCode: 0, output: 'v24.23.0\n' });
    useCase = useCaseOn('linux');
  });

  describe('git', () => {
    it('should offer no install to a page on another device', async () => {
      expect(await useCaseOn('darwin').execute({ onServerMachine: false })).toMatchObject({ git: { ok: false }, installable: [] });
    });

    it('should report git as ok, offering no install, when it is on the PATH', async () => {
      git.available = true;

      expect(await useCaseOn('darwin').execute({ onServerMachine: true })).toMatchObject({ git: { ok: true }, installable: [] });
      expect(userPath.refreshes).toBe(0);
      expect(userPath.settles).toBe(1);
    });

    it('should offer the Xcode Command Line Tools on macOS when git is missing', async () => {
      expect(await useCaseOn('darwin').execute({ onServerMachine: true })).toMatchObject({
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
      git.available = true;

      expect((await useCase.execute({ refresh: true, onServerMachine: true })).git.ok).toBe(true);
      expect(userPath.refreshes).toBe(1);
    });
  });

  describe('Node.js', () => {
    it('should accept the minimum major and newer, reading the version node prints', async () => {
      fileSystem.addBinary('node');

      expect((await useCase.execute({ onServerMachine: true })).node).toEqual({ ok: true, version: '24.23.0' });
      expect(runner.runs).toEqual([{ command: 'node', args: ['--version'], signal: expect.any(AbortSignal) }]);
    });

    it('should say where to download Node.js when it is not on the PATH, without running anything', async () => {
      expect((await useCase.execute({ onServerMachine: true })).node).toMatchObject({
        ok: false,
        code: 'requirement.nodeDownload',
        params: { minimum: 24, url: 'https://nodejs.org/en/download' },
      });
      expect(runner.runs).toEqual([]);
    });

    it.each([
      ['exits with an error', async () => ({ exitCode: 1, output: 'Access is denied.' })],
      ['prints no version', async () => ({ exitCode: 0, output: 'node' })],
      ['cannot start', async () => Promise.reject(new Error('spawn node ENOENT'))],
    ])('should say to reinstall a Node.js on the PATH that %s', async (_case, result) => {
      fileSystem.addBinary('node');
      runner.runResult = result;

      expect((await useCase.execute({ onServerMachine: true })).node).toMatchObject({
        ok: false,
        code: 'requirement.nodeNotRunning',
        params: { url: 'https://nodejs.org/en/download' },
      });
    });

    it.each([
      ['win32', { manager: 'nvm-windows', managerUrl: 'https://github.com/coreybutler/nvm-windows' }],
      ['darwin', { manager: 'nvm', managerUrl: 'https://github.com/nvm-sh/nvm' }],
      ['linux', { manager: 'nvm', managerUrl: 'https://github.com/nvm-sh/nvm' }],
    ] as const)('should tell an old Node.js to update or switch versions with the manager of %s', async (platform, manager) => {
      fileSystem.addBinary('node');
      runner.runResult = async () => ({ exitCode: 0, output: 'v18.19.0' });

      expect((await useCaseOn(platform).execute({ onServerMachine: true })).node).toMatchObject({
        ok: false,
        version: '18.19.0',
        code: 'requirement.nodeOutdated',
        params: { version: '18.19.0', minimum: 24, ...manager },
      });
    });
  });

  describe('pnpm', () => {
    it('should report pnpm as ok when it is on the PATH, and say how to install it otherwise', async () => {
      expect((await useCase.execute({ onServerMachine: true })).pnpm).toMatchObject({
        ok: false,
        code: 'requirement.pnpmInstall',
        params: { url: 'https://pnpm.io/installation' },
      });

      fileSystem.addBinary('pnpm');

      expect((await useCase.execute({ onServerMachine: true })).pnpm).toEqual({ ok: true });
    });
  });
});
