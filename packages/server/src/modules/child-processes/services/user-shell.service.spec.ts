import { Logger } from '@nestjs/common';
import { join } from 'node:path';

import { shellRead, StubUserShellSource } from '../testing/stub-user-shell.js';

import { UserShellService } from './user-shell.service.js';


const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

describe('UserShellService', () => {
  const create = (source: StubUserShellSource) => new UserShellService(source);

  beforeEach(() => {
    rs.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    rs.stubEnv('HOME', '/home/me');
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
    rs.useRealTimers();
  });

  it('should settle once the refresh in flight ends, and at once when none runs, even after a failed read', async () => {
    rs.stubEnv('PATH', '/usr/bin');
    const source = new StubUserShellSource([shellRead('/opt/bin')]);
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

  it('should put the user\'s PATH first, then the process PATH, each folder once', async () => {
    rs.stubEnv('PATH', '/usr/bin:/bin:/opt/homebrew/bin');

    await create(new StubUserShellSource([shellRead('/opt/homebrew/bin: /usr/bin :/home/me/.local/bin')])).refresh();

    expect(process.env.PATH).toBe(['/opt/homebrew/bin', '/usr/bin', '/home/me/.local/bin', '/bin'].join(':'));
  });

  it('should put ~/.local/bin last on macOS and Linux when no earlier folder has it', async () => {
    rs.stubEnv('PATH', '/usr/bin:/bin');

    await create(new StubUserShellSource([shellRead('/opt/homebrew/bin')])).refresh();

    expect(process.env.PATH).toBe('/opt/homebrew/bin:/usr/bin:/bin:/home/me/.local/bin');
  });

  it('should keep ~/.local/bin where the user\'s PATH has it, so a CLI the user put earlier still wins', async () => {
    rs.stubEnv('PATH', '/usr/bin:/home/me/.local/bin');

    await create(new StubUserShellSource([shellRead('/home/me/.local/bin:/opt/homebrew/bin')])).refresh();

    expect(process.env.PATH).toBe('/home/me/.local/bin:/opt/homebrew/bin:/usr/bin');
  });

  it('should keep the process PATH, with ~/.local/bin last, when the read fails', async () => {
    rs.stubEnv('PATH', '/usr/bin');

    await create(new StubUserShellSource([shellRead(null)])).refresh();

    expect(process.env.PATH).toBe('/usr/bin:/home/me/.local/bin');
  });

  it('should compare folders on Windows case-insensitively, without the trailing slash', async () => {
    rs.stubEnv('PATH', 'C:\\Windows\\System32;C:\\Tools\\');

    await create(new StubUserShellSource([shellRead('c:\\windows\\system32\\;C:\\Users\\Zoë\\bin;c:\\tools')], true)).refresh();

    expect(process.env.PATH?.split(';')).toEqual([
      'c:\\windows\\system32\\',
      'C:\\Users\\Zoë\\bin',
      'c:\\tools',
      join('/home/me', '.local', 'bin'),
    ]);
  });

  it('should add ~/.local/bin once on Windows, whatever the case of the folder the PATH already lists', async () => {
    rs.stubEnv('PATH', '');

    await create(new StubUserShellSource([shellRead(`${join('/HOME/me', '.local', 'bin')}${'\\'}`)], true)).refresh();

    expect(process.env.PATH?.split(';')).toEqual([`${join('/HOME/me', '.local', 'bin')}\\`]);
  });

  it('should share one read between calls made while it runs', async () => {
    let release!: () => void;
    const source = new StubUserShellSource([shellRead('/a')]);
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

  it('should give the server\'s variables over what the shell exports, without what it sets about itself, with its command shell', async () => {
    const commandShell = { path: '/bin/zsh', snapshot: '/data/shell/snapshot.zsh' };
    const service = create(new StubUserShellSource([shellRead('/opt/bin', { variables: { PATH: '/opt/bin', NVM_DIR: '/home/me/.nvm', JAVA_HOME: '/shell/java', SHLVL: '2', _: '/usr/bin/env', PWD: '/home/me', OLDPWD: '/' }, commandShell })]));

    await service.refresh();

    rs.stubEnv('NVM_DIR', undefined);
    rs.stubEnv('SHLVL', undefined);
    rs.stubEnv('JAVA_HOME', '/server/java');
    expect(service.environment()).toMatchObject({ NVM_DIR: '/home/me/.nvm', JAVA_HOME: '/server/java', PATH: process.env.PATH });
    expect(service.environment()).not.toHaveProperty('SHLVL');
    expect(service.commandShell()).toEqual(commandShell);
    expect(service.problem()).toBeNull();
  });

  it('should keep the last variables, command shell and problem when a read fails, and tell the listeners of every read', async () => {
    const commandShell = { path: '/bin/zsh', snapshot: '/data/shell/snapshot.zsh' };
    const source = new StubUserShellSource([
      shellRead('/opt/bin', { variables: { PATH: '/opt/bin', NVM_DIR: '/n' }, commandShell }),
      { variables: null, commandShell: null, problem: { shell: 'zsh', reason: 'timedOut', seconds: 10 } },
    ]);
    const service = create(source);
    let reads = 0;
    const unsubscribe = service.onRead(() => {
      reads += 1;
    });

    await service.refresh();
    await service.refresh();
    unsubscribe();
    await service.refresh();

    rs.stubEnv('NVM_DIR', undefined);
    expect(service.environment()).toMatchObject({ NVM_DIR: '/n' });
    expect(service.commandShell()).toEqual(commandShell);
    expect(service.problem()).toBeNull();
    expect(reads).toBe(2);
  });

  it('should withhold what started the server, and keep what the user\'s shell exports by the same names', async () => {
    rs.stubEnv('FORCE_COLOR', '1');
    rs.stubEnv('PWD', '/home/user/host-app');
    rs.stubEnv('OLDPWD', '/home/user');
    rs.stubEnv('INIT_CWD', '/home/user/host-app');
    rs.stubEnv('PROJECT_CWD', '/home/user/host-app');
    rs.stubEnv('npm_package_name', 'host-app');
    const service = create(new StubUserShellSource([shellRead('/opt/bin', { variables: { PATH: '/opt/bin', npm_config_prefix: '/home/me/.npm-global' } })]));

    await service.refresh();
    const environment = service.environment();

    expect(Object.keys(environment).filter(name => ['PWD', 'OLDPWD', 'INIT_CWD', 'PROJECT_CWD', 'FORCE_COLOR', 'npm_package_name'].includes(name))).toEqual([]);
    expect(environment).toMatchObject({ npm_config_prefix: '/home/me/.npm-global' });
  });

  it('should report the problem of a failed read when no earlier read gave a command shell', async () => {
    const problem = { shell: 'zsh', reason: 'failed' } as const;
    const service = create(new StubUserShellSource([{ variables: null, commandShell: null, problem }]));

    await service.refresh();

    expect(service.commandShell()).toBeNull();
    expect(service.problem()).toEqual(problem);
  });

  it('should refresh in the background only a PATH read a minute ago or more', async () => {
    rs.useFakeTimers({ toFake: ['Date'] });
    const source = new StubUserShellSource([shellRead('/a')]);
    const service = create(source);

    await service.refresh();
    service.refreshStale();
    expect(source.reads).toBe(1);
    rs.setSystemTime(Date.now() + 60_000);
    service.refreshStale();

    await rs.waitFor(() => expect(source.reads).toBe(2));
  });
});
