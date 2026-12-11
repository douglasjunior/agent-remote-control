import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { StubUserShell } from '../../child-processes/testing/stub-user-shell.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { StubRequirementCatalog } from '../testing/stub-requirement-catalog.js';

import { PathGitAvailabilityAdapter } from './path-git-availability.adapter.js';


describe('PathGitAvailabilityAdapter', () => {
  let fileSystem: StubFileSystem;
  let userShell: StubUserShell;
  let runner: StubProcessRunner;
  const adapterOn = (platform: NodeJS.Platform) => new PathGitAvailabilityAdapter(fileSystem, userShell, runner, new StubRequirementCatalog(platform));

  beforeEach(() => {
    fileSystem = new StubFileSystem();
    userShell = new StubUserShell();
    runner = new StubProcessRunner();
  });

  it.each(['darwin', 'win32', 'linux'] as const)('should find no git on %s when the merged PATH has none, running nothing', async (platform) => {
    expect(await adapterOn(platform).isAvailable()).toBe(false);
    expect(userShell.settles).toBe(1);
    expect(runner.runs).toEqual([]);
  });

  it.each(['win32', 'linux'] as const)('should take the git on the PATH of %s as it is', async (platform) => {
    fileSystem.addBinary('git');

    expect(await adapterOn(platform).isAvailable()).toBe(true);
    expect(runner.runs).toEqual([]);
  });

  it('should count the macOS stub /usr/bin/git only with the Command Line Tools', async () => {
    fileSystem.addBinary('git', '/usr/bin/git');
    runner.runResult = async () => ({ exitCode: 2, output: 'xcode-select: error: unable to get active developer directory' });

    expect(await adapterOn('darwin').isAvailable()).toBe(false);
    expect(runner.runs).toEqual([{ command: 'xcode-select', args: ['-p'], signal: expect.any(AbortSignal) }]);

    runner.runResult = async () => ({ exitCode: 0, output: '/Library/Developer/CommandLineTools' });

    expect(await adapterOn('darwin').isAvailable()).toBe(true);
  });

  it('should take another git of macOS (Homebrew\'s, say) as it is, without the Command Line Tools', async () => {
    fileSystem.addBinary('git', '/opt/homebrew/bin/git');

    expect(await adapterOn('darwin').isAvailable()).toBe(true);
    expect(runner.runs).toEqual([]);
  });
});
