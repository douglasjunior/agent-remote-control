import { Logger } from '@nestjs/common';
import { EventEmitter } from 'node:events';

import { dataDirectoryAt } from '../testing/fixed-directories.js';

import { LoginShellSourceAdapter } from './login-shell-source.adapter.js';


type ChildLike = EventEmitter & { stdout: EventEmitter & { setEncoding: () => void; destroy: () => void }; kill: ReturnType<typeof rs.fn> };

let child: ChildLike;

rs.mock('node:child_process', () => ({
  spawn: rs.fn(() => child),
}));
rs.mock('node:fs/promises', () => ({
  mkdir: rs.fn(() => Promise.resolve()),
  rename: rs.fn(() => Promise.resolve()),
}));

const { spawn } = await import('node:child_process');
const { mkdir, rename } = await import('node:fs/promises');
const spawnMock = rs.mocked(spawn);
const mkdirMock = rs.mocked(mkdir);
const renameMock = rs.mocked(rename);

const START = '__ARC_SHELL_VARIABLES__';
const END = '__ARC_SHELL_VARIABLES_END__';

/** What the shell prints: text of its startup files, then the variables between the markers. */
const printed = (variables: Record<string, unknown>) => `Welcome!\n${START}${JSON.stringify(variables)}${END}\n`;

describe('LoginShellSourceAdapter', () => {
  const adapter = new LoginShellSourceAdapter(dataDirectoryAt('/data'));
  let warn: ReturnType<typeof rs.spyOn>;

  /** Starts a read and lets the shell answer once it was spawned. */
  const read = async (answer: (shell: ChildLike) => void) => {
    const result = adapter.read();
    await rs.waitFor(() => expect(spawnMock).toHaveBeenCalled());
    answer(child);
    return result;
  };

  beforeEach(() => {
    child = Object.assign(new EventEmitter(), {
      stdout: Object.assign(new EventEmitter(), { setEncoding: () => undefined, destroy: () => undefined }),
      kill: rs.fn(() => {
        child.emit('close', null);
      }),
    });
    warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    spawnMock.mockClear();
    mkdirMock.mockClear();
    renameMock.mockClear();
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
    rs.useRealTimers();
  });

  it('should take the variables zsh exports and its functions and aliases, written whole to the snapshot, once printed', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');

    const result = await read((shell) => {
      const output = printed({ PATH: '/opt/homebrew/bin:/usr/bin', NVM_DIR: '/home/me/.nvm', COUNT: 1 });
      shell.stdout.emit('data', output.slice(0, 20));
      shell.stdout.emit('data', `${output.slice(20)}Bye from .zlogout\n`);
    });

    expect(result).toEqual({
      variables: { PATH: '/opt/homebrew/bin:/usr/bin', NVM_DIR: '/home/me/.nvm' },
      commandShell: { path: '/bin/zsh', snapshot: '/data/shell/snapshot.zsh' },
      problem: null,
    });
    expect(adapter.windows).toBe(false);
    expect(mkdirMock).toHaveBeenCalledWith('/data/shell', { recursive: true });
    expect(renameMock).toHaveBeenCalledWith('/data/shell/snapshot.zsh.tmp', '/data/shell/snapshot.zsh');
    const [file, args, options] = spawnMock.mock.calls[0] as unknown as [string, string[], { stdio: unknown; env: NodeJS.ProcessEnv }];
    expect(file).toBe('/bin/zsh');
    expect(args[0]).toBe('-ilc');
    expect(args[1]).toContain('builtin typeset -f');
    expect(args[1]).toContain('&& "$ARC_SHELL_NODE" -e "$ARC_SHELL_PRINT"');
    expect(options.stdio).toEqual(['ignore', 'pipe', 'ignore']);
    expect(options.env).toMatchObject({ ARC_SHELL_SNAPSHOT: '/data/shell/snapshot.zsh.tmp', ARC_SHELL_NODE: process.execPath });
    expect(options.env.ARC_SHELL_PRINT).toContain(END);
  });

  it('should tell bash to expand the aliases of its snapshot', async () => {
    rs.stubEnv('SHELL', '/usr/local/bin/bash');

    const result = await read((shell) => {
      shell.stdout.emit('data', printed({ PATH: '/usr/bin' }));
      shell.emit('close', 0);
    });

    expect(result.commandShell).toEqual({ path: '/usr/local/bin/bash', snapshot: '/data/shell/snapshot.bash' });
    expect((spawnMock.mock.calls[0] as unknown as [string, string[]])[1][1]).toContain('shopt -s expand_aliases');
  });

  it('should read the variables of a shell whose functions it cannot load, and say it is not supported', async () => {
    rs.stubEnv('SHELL', '/opt/homebrew/bin/fish');

    const result = await read((shell) => {
      shell.stdout.emit('data', printed({ PATH: '/usr/bin' }));
      shell.emit('close', 0);
    });

    expect(result).toEqual({ variables: { PATH: '/usr/bin' }, commandShell: null, problem: { shell: 'fish', reason: 'unsupported' } });
    expect((spawnMock.mock.calls[0] as unknown as [string, string[]])[1]).toEqual(['-ilc', '"$ARC_SHELL_NODE" -e "$ARC_SHELL_PRINT"']);
    expect(mkdirMock).not.toHaveBeenCalled();
  });

  it('should use /bin/sh without SHELL, which has no functions to load and no problem', async () => {
    rs.stubEnv('SHELL', '');

    const result = await read((shell) => {
      shell.stdout.emit('data', printed({ PATH: '/usr/bin' }));
      shell.emit('close', 0);
    });

    expect(result).toEqual({ variables: { PATH: '/usr/bin' }, commandShell: null, problem: null });
    expect(spawnMock).toHaveBeenCalledWith('/bin/sh', expect.anything(), expect.anything());
  });

  it.each([
    ['no variables', 'Welcome!\n'],
    ['no end of the variables', `${START}{}`],
    ['variables that are not JSON', `${START}{${END}`],
  ])('should fail a read that printed %s', async (_case, output) => {
    rs.stubEnv('SHELL', '/bin/zsh');

    const result = await read((shell) => {
      shell.stdout.emit('data', output);
      shell.emit('close', 1);
    });

    expect(result).toEqual({ variables: null, commandShell: null, problem: { shell: 'zsh', reason: 'failed' } });
    expect(warn).toHaveBeenCalledWith('user_shell_read_failed: /bin/zsh printed no variables');
    expect(renameMock).not.toHaveBeenCalled();
  });

  it('should fail a read whose shell cannot start', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');

    const result = await read((shell) => {
      shell.emit('error', new Error('spawn ENOENT'));
      shell.emit('close', null);
    });

    expect(result.problem).toEqual({ shell: 'zsh', reason: 'failed' });
    expect(warn).toHaveBeenCalledWith('user_shell_read_failed: spawn ENOENT');
  });

  it('should kill a shell that takes longer than 10 s with SIGKILL and say it timed out, without waiting for it to close', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    child.kill = rs.fn();
    const result = adapter.read();
    await rs.waitFor(() => expect(spawnMock).toHaveBeenCalled());
    child.stdout.emit('data', `Welcome!\n${START}{"PATH":"/partial"`);

    await rs.advanceTimersByTimeAsync(10_000);

    await expect(result).resolves.toEqual({ variables: null, commandShell: null, problem: { shell: 'zsh', reason: 'timedOut', seconds: 10 } });
    expect(child.kill).toHaveBeenCalledWith('SIGKILL');
  });

  it('should fail before running the shell when the snapshot folder cannot be made', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');
    mkdirMock.mockRejectedValueOnce(new Error('EACCES'));

    await expect(adapter.read()).resolves.toEqual({ variables: null, commandShell: null, problem: { shell: 'zsh', reason: 'failed' } });
    expect(spawnMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('user_shell_read_failed: EACCES');
  });

  it('should fail the read when the snapshot cannot replace the last one', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');
    renameMock.mockRejectedValueOnce(new Error('EXDEV'));

    const result = await read((shell) => {
      shell.stdout.emit('data', printed({ PATH: '/usr/bin' }));
      shell.emit('close', 0);
    });

    expect(result).toEqual({ variables: null, commandShell: null, problem: { shell: 'zsh', reason: 'failed' } });
    expect(warn).toHaveBeenCalledWith('user_shell_read_failed: EXDEV');
  });
});
