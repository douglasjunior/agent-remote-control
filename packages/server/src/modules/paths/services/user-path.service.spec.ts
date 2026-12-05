import { Logger } from '@nestjs/common';
import { join } from 'node:path';

import { dataDirectoryAt } from '../testing/fixed-directories.js';
import { StubUserPathSource } from '../testing/stub-user-path.js';

import { AgentToolsDirectoryService } from './agent-tools-directory.service.js';
import { UserPathService } from './user-path.service.js';


describe('UserPathService', () => {
  const agentTools = new AgentToolsDirectoryService(dataDirectoryAt('/data'));
  const create = (source: StubUserPathSource) => new UserPathService(source, agentTools);

  beforeEach(() => {
    rs.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    rs.stubEnv('ARC_TOOLCHAIN_DIR', '');
    rs.stubEnv('AGENT_TOOLS_DIR', '/tools');
    rs.stubEnv('HOME', '/home/me');
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
    rs.useRealTimers();
  });

  it('should put the pinned folders first, the vendor scripts\' ~/.local/bin among them, then the user\'s PATH, then the process PATH, each folder once', async () => {
    rs.stubEnv('ARC_TOOLCHAIN_DIR', '/app/toolchain');
    rs.stubEnv('PATH', '/usr/bin:/bin:/opt/homebrew/bin');

    await create(new StubUserPathSource(['/opt/homebrew/bin: /usr/bin :/home/me/.local/bin'])).refresh();

    expect(process.env.PATH).toBe([join('/app/toolchain', 'bin'), join('/tools', 'bin'), join('/home/me', '.local', 'bin'), '/opt/homebrew/bin', '/usr/bin', '/bin'].join(':'));
  });

  it('should keep the process PATH, behind the pinned folders, when the read fails', async () => {
    rs.stubEnv('PATH', '/usr/bin');

    await create(new StubUserPathSource([null])).refresh();

    expect(process.env.PATH).toBe(`${join('/tools', 'bin')}:${join('/home/me', '.local', 'bin')}:/usr/bin`);
  });

  it('should compare folders on Windows case-insensitively, without the trailing slash, and pin MinGit', async () => {
    rs.stubEnv('ARC_TOOLCHAIN_DIR', 'C:\\ARC\\toolchain');
    rs.stubEnv('PATH', 'C:\\Windows\\System32;C:\\Tools\\');

    await create(new StubUserPathSource(['c:\\windows\\system32\\;C:\\Users\\Zoë\\bin;c:\\tools'], true)).refresh();

    expect(process.env.PATH?.split(';')).toEqual([
      join('C:\\ARC\\toolchain', 'bin'),
      join('C:\\ARC\\toolchain', 'git', 'cmd'),
      '/tools',
      'c:\\windows\\system32\\',
      'C:\\Users\\Zoë\\bin',
      'c:\\tools',
    ]);
  });

  it('should share one read between calls made while it runs', async () => {
    let release!: () => void;
    const source = new StubUserPathSource(['/a']);
    source.release = new Promise<void>((resolve) => {
      release = resolve;
    });
    const service = create(source);

    const first = service.refresh();
    const second = service.refresh();
    release();
    await Promise.all([first, second]);
    await service.refresh();

    expect(source.reads).toBe(2);
  });

  it('should refresh in the background only a PATH read a minute ago or more', async () => {
    rs.useFakeTimers({ toFake: ['Date'] });
    const source = new StubUserPathSource(['/a']);
    const service = create(source);

    await service.refresh();
    service.refreshStale();
    expect(source.reads).toBe(1);
    rs.setSystemTime(Date.now() + 60_000);
    service.refreshStale();

    await rs.waitFor(() => expect(source.reads).toBe(2));
  });
});
