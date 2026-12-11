import { tmpdir } from 'node:os';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { StubUserShell } from '../../child-processes/testing/stub-user-shell.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { StubGitAvailability } from '../testing/stub-git-availability.js';
import { StubRequirementCatalog } from '../testing/stub-requirement-catalog.js';

import { CheckRequirementsUseCase } from './check-requirements.use-case.js';


describe('CheckRequirementsUseCase', () => {
  let fileSystem: StubFileSystem;
  let userShell: StubUserShell;
  let runner: StubProcessRunner;
  let git: StubGitAvailability;
  const useCaseOn = (platform: NodeJS.Platform) => new CheckRequirementsUseCase(fileSystem, userShell, runner, git, new StubRequirementCatalog(platform));
  let useCase: CheckRequirementsUseCase;

  beforeEach(() => {
    fileSystem = new StubFileSystem();
    userShell = new StubUserShell();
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
      expect(userShell.refreshes).toBe(0);
      expect(userShell.settles).toBe(1);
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
      expect(userShell.refreshes).toBe(1);
    });
  });

  describe('Node.js', () => {
    it('should accept the minimum major and newer, reading the version node prints', async () => {
      fileSystem.addBinary('node');

      expect((await useCase.execute({ onServerMachine: true })).node).toEqual({ ok: true, version: '24.23.0' });
      expect(runner.runs).toContainEqual({ command: 'node', args: ['--version'], cwd: tmpdir(), signal: expect.any(AbortSignal) });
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
    it('should accept pnpm 10 and newer, asked in a folder of no project so no packageManager answers', async () => {
      fileSystem.addBinary('pnpm');
      runner.runResult = async command => ({ exitCode: 0, output: command === 'pnpm' ? '10.4.1\n' : 'v24.23.0' });

      expect((await useCase.execute({ onServerMachine: true })).pnpm).toEqual({ ok: true, version: '10.4.1' });
      expect(runner.runs).toContainEqual({ command: 'pnpm', args: ['--version'], cwd: tmpdir(), signal: expect.any(AbortSignal) });
    });

    it.each([
      ['win32', 'requirement.pnpmInstall'],
      ['darwin', 'requirement.pnpmStandalone'],
      ['linux', 'requirement.pnpmStandalone'],
    ] as const)('should say how to install pnpm on %s, where npm needs no administrator or does', async (platform, code) => {
      expect((await useCaseOn(platform).execute({ onServerMachine: true })).pnpm).toMatchObject({
        ok: false,
        code,
        params: { url: 'https://pnpm.io/installation' },
      });
    });

    it('should read the version on its own line, around the notes a shim prints', async () => {
      fileSystem.addBinary('pnpm');
      runner.runResult = async command => ({
        exitCode: 0,
        output: command === 'pnpm' ? '! Corepack is about to download https://registry.npmjs.org/pnpm/-/pnpm-10.4.1.tgz\n10.4.1\n' : 'v24.23.0',
      });

      expect((await useCase.execute({ onServerMachine: true })).pnpm).toEqual({ ok: true, version: '10.4.1' });
    });

    it.each([
      ['a pre-release', '11.0.0-rc.1\n', '11.0.0'],
      ['Windows line endings', '10.4.1\r\n', '10.4.1'],
      ['notes after it', '10.4.1\nUpdate available! 10.4.1 → 10.5.0.\n', '10.4.1'],
    ])('should read the version through %s', async (_case, printed, version) => {
      fileSystem.addBinary('pnpm');
      runner.runResult = async command => ({ exitCode: 0, output: command === 'pnpm' ? printed : 'v24.23.0' });

      expect((await useCase.execute({ onServerMachine: true })).pnpm).toEqual({ ok: true, version });
    });

    it('should tell an old pnpm to update the way it was installed, and one that does not run to be reinstalled', async () => {
      fileSystem.addBinary('pnpm');
      runner.runResult = async command => ({ exitCode: 0, output: command === 'pnpm' ? '9.15.9' : 'v24.23.0' });

      expect((await useCase.execute({ onServerMachine: true })).pnpm).toMatchObject({
        ok: false,
        version: '9.15.9',
        code: 'requirement.pnpmOutdated',
        params: { version: '9.15.9', minimum: 10, url: 'https://pnpm.io/installation' },
      });

      runner.runResult = async command => ({ exitCode: command === 'pnpm' ? 1 : 0, output: 'v24.23.0' });

      expect((await useCase.execute({ onServerMachine: true })).pnpm).toMatchObject({ ok: false, code: 'requirement.pnpmNotRunning' });
    });
  });
});
