import { Logger } from '@nestjs/common';
import { join } from 'node:path';

import { StubUserPathSource } from '../testing/stub-user-path.js';

import { UserPathService } from './user-path.service.js';


const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

describe('UserPathService', () => {
  const create = (source: StubUserPathSource) => new UserPathService(source);

  beforeEach(() => {
    rs.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    rs.stubEnv('ARC_TOOLCHAIN_DIR', '');
    rs.stubEnv('HOME', '/home/me');
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
    rs.useRealTimers();
  });

  it('should settle once the refresh in flight ends, and at once when none runs, even after a failed read', async () => {
    rs.stubEnv('PATH', '/usr/bin');
    const source = new StubUserPathSource(['/opt/bin']);
    const release = deferred<void>();
    source.release = release.promise;
    const service = create(source);
    await service.settled();

    void service.refresh();
    let settled = false;
    const waiting = service.settled().then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    release.resolve();
    await waiting;

    expect(process.env.PATH).toContain('/opt/bin');
    source.read = () => Promise.reject(new Error('shell gone'));
    void service.refresh().catch(() => undefined);
    await expect(service.settled()).resolves.toBeUndefined();
  });

  it('should put the pinned folders first, then the user\'s PATH, then the process PATH, each folder once', async () => {
    rs.stubEnv('ARC_TOOLCHAIN_DIR', '/app/toolchain');
    rs.stubEnv('PATH', '/usr/bin:/bin:/opt/homebrew/bin');

    await create(new StubUserPathSource(['/opt/homebrew/bin: /usr/bin :/home/me/.local/bin'])).refresh();

    expect(process.env.PATH).toBe([join('/app/toolchain', 'bin'), '/opt/homebrew/bin', '/usr/bin', '/home/me/.local/bin', '/bin'].join(':'));
  });

  it('should put ~/.local/bin last on macOS and Linux when no earlier folder has it', async () => {
    rs.stubEnv('PATH', '/usr/bin:/bin');

    await create(new StubUserPathSource(['/opt/homebrew/bin'])).refresh();

    expect(process.env.PATH).toBe('/opt/homebrew/bin:/usr/bin:/bin:/home/me/.local/bin');
  });

  it('should keep ~/.local/bin where the user\'s PATH has it, so a CLI the user put earlier still wins', async () => {
    rs.stubEnv('PATH', '/usr/bin:/home/me/.local/bin');

    await create(new StubUserPathSource(['/home/me/.local/bin:/opt/homebrew/bin'])).refresh();

    expect(process.env.PATH).toBe('/home/me/.local/bin:/opt/homebrew/bin:/usr/bin');
  });

  it('should keep the process PATH, with ~/.local/bin last, when the read fails', async () => {
    rs.stubEnv('PATH', '/usr/bin');

    await create(new StubUserPathSource([null])).refresh();

    expect(process.env.PATH).toBe('/usr/bin:/home/me/.local/bin');
  });

  it('should compare folders on Windows case-insensitively, without the trailing slash, and pin MinGit', async () => {
    rs.stubEnv('ARC_TOOLCHAIN_DIR', 'C:\\ARC\\toolchain');
    rs.stubEnv('PATH', 'C:\\Windows\\System32;C:\\Tools\\');

    await create(new StubUserPathSource(['c:\\windows\\system32\\;C:\\Users\\Zoë\\bin;c:\\tools'], true)).refresh();

    expect(process.env.PATH?.split(';')).toEqual([
      join('C:\\ARC\\toolchain', 'bin'),
      join('C:\\ARC\\toolchain', 'git', 'cmd'),
      'c:\\windows\\system32\\',
      'C:\\Users\\Zoë\\bin',
      'c:\\tools',
      join('/home/me', '.local', 'bin'),
    ]);
  });

  it('should add ~/.local/bin once on Windows, whatever the case of the folder the PATH already lists', async () => {
    rs.stubEnv('PATH', '');

    await create(new StubUserPathSource([`${join('/HOME/me', '.local', 'bin')}${'\\'}`], true)).refresh();

    expect(process.env.PATH?.split(';')).toEqual([`${join('/HOME/me', '.local', 'bin')}\\`]);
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
