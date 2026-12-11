import { Logger } from '@nestjs/common';
import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';

import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubChildProcessRegistry } from '../testing/stub-child-process-registry.js';

import { LoginShellSourceAdapter } from './login-shell-source.adapter.js';


type ChildLike = EventEmitter & { stdout: EventEmitter & { setEncoding: () => void; destroy: () => void } };

let child: ChildLike;

rs.mock('node:child_process', () => ({
  spawn: rs.fn(() => child),
}));
rs.mock('node:fs/promises', () => ({
  mkdir: rs.fn(() => Promise.resolve()),
  chmod: rs.fn(() => Promise.resolve()),
  rename: rs.fn(() => Promise.resolve()),
}));

const { spawn } = await import('node:child_process');
const { chmod, mkdir, rename } = await import('node:fs/promises');
const spawnMock = rs.mocked(spawn);
const mkdirMock = rs.mocked(mkdir);
const chmodMock = rs.mocked(chmod);
const renameMock = rs.mocked(rename);

/** The token of the read in flight, which its markers hold. */
const token = () => (spawnMock.mock.calls.at(-1) as unknown as [string, string[], { env: NodeJS.ProcessEnv }])[2].env.ARC_SHELL_TOKEN!;
const start = () => `${token()}:start`;
const end = () => `${token()}:end`;

/** What the shell prints: text of its startup files, then the variables between the markers of the read. */
const printed = (variables: Record<string, unknown>) => `Welcome!\n${start()}${JSON.stringify(variables)}${end()}\n`;

type SpawnCall = [string, string[], { stdio: unknown; detached: boolean; env: NodeJS.ProcessEnv }];

describe('LoginShellSourceAdapter', () => {
  let registry: StubChildProcessRegistry;
  let adapter: LoginShellSourceAdapter;
  let warn: ReturnType<typeof rs.spyOn>;

  const spawned = () => spawnMock.mock.calls[0] as unknown as SpawnCall;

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
    });
    registry = new StubChildProcessRegistry();
    adapter = new LoginShellSourceAdapter(dataDirectoryAt('/data'), registry);
    warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    spawnMock.mockClear();
    mkdirMock.mockClear();
    chmodMock.mockClear();
    renameMock.mockClear();
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
    rs.useRealTimers();
  });

  it('should take the variables zsh exports and its functions and aliases, written private and whole to the snapshot, once printed', async () => {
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
    expect(chmodMock.mock.calls).toEqual([['/data/shell', 0o700], ['/data/shell/snapshot.zsh.tmp', 0o600]]);
    expect(renameMock).toHaveBeenCalledWith('/data/shell/snapshot.zsh.tmp', '/data/shell/snapshot.zsh');
    const [file, args, options] = spawned();
    expect(file).toBe('/bin/zsh');
    expect(args[0]).toBe('-ilc');
    expect(args[1]).toMatch(/^builtin umask 077; builtin unfunction -m "TRAP\*";/);
    expect(args[1]).toContain('builtin alias -rL');
    expect(args[1]).toContain('&& "$ARC_SHELL_NODE" -e "$ARC_SHELL_PRINT"');
    expect(options).toMatchObject({ stdio: ['ignore', 'pipe', 'ignore'], detached: true });
    expect(options.env).toMatchObject({ ARC_SHELL_SNAPSHOT: '/data/shell/snapshot.zsh.tmp', ARC_SHELL_NODE: process.execPath });
    expect(options.env.ARC_SHELL_PRINT).toContain('ARC_SHELL_TOKEN');
    expect(options.env.ARC_SHELL_TOKEN).toMatch(/^[0-9a-f-]{36}$/);
    expect(registry.registered).toEqual([{ child, registration: { leadsGroup: true } }]);
  });

  it('should start the shell without the server\'s own variables', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');
    rs.stubEnv('DISCORD_BOT_TOKEN', 'secret');
    rs.stubEnv('HOME', '/home/me');

    await read((shell) => {
      shell.stdout.emit('data', printed({}));
    });

    expect(spawned()[2].env).not.toHaveProperty('DISCORD_BOT_TOKEN');
    expect(spawned()[2].env).toMatchObject({ HOME: '/home/me' });
  });

  it('should tell bash to expand the aliases of its snapshot and write over a file left behind', async () => {
    rs.stubEnv('SHELL', '/usr/local/bin/bash');

    const result = await read((shell) => {
      shell.stdout.emit('data', printed({ PATH: '/usr/bin' }));
    });

    expect(result.commandShell).toEqual({ path: '/usr/local/bin/bash', snapshot: '/data/shell/snapshot.bash' });
    expect(spawned()[1][1]).toContain('shopt -s expand_aliases');
    expect(spawned()[1][1]).toContain('>| "$ARC_SHELL_SNAPSHOT"');
  });

  it.each([
    ['fish', '/opt/homebrew/bin/fish', '-ilc'],
    ['tcsh', '/bin/tcsh', '-c'],
  ])('should read the variables of %s, whose functions it cannot load, and say it is not supported', async (name, path, flags) => {
    rs.stubEnv('SHELL', path);

    const result = await read((shell) => {
      shell.stdout.emit('data', printed({ PATH: '/usr/bin' }));
    });

    expect(result).toEqual({ variables: { PATH: '/usr/bin' }, commandShell: null, problem: { shell: name, reason: 'unsupported' } });
    expect(spawned()[1]).toEqual([flags, '"$ARC_SHELL_NODE" -e "$ARC_SHELL_PRINT"']);
    expect(mkdirMock).not.toHaveBeenCalled();
  });

  it('should use /bin/sh without SHELL, which has no functions to load and no problem', async () => {
    rs.stubEnv('SHELL', '');

    const result = await read((shell) => {
      shell.stdout.emit('data', printed({ PATH: '/usr/bin' }));
    });

    expect(result).toEqual({ variables: { PATH: '/usr/bin' }, commandShell: null, problem: null });
    expect(spawned()[0]).toBe('/bin/sh');
  });

  it.each([
    ['no variables', () => 'Welcome!\n'],
    ['no end of the variables', () => `${start()}{}`],
    ['variables that are not JSON', () => `${start()}{${end()}`],
  ])('should fail a read that printed %s', async (_case, output) => {
    rs.stubEnv('SHELL', '/bin/zsh');

    const result = await read((shell) => {
      shell.stdout.emit('data', output());
      shell.emit('close', 1);
    });

    expect(result).toEqual({ variables: null, commandShell: null, problem: { shell: 'zsh', reason: 'failed' } });
    expect(warn).toHaveBeenCalledWith('user_shell_read_failed: /bin/zsh printed no variables');
    expect(renameMock).not.toHaveBeenCalled();
  });

  it('should take the printed variables when a startup file prints the environment of the read first', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');

    const result = await read((shell) => {
      shell.stdout.emit('data', `ARC_SHELL_TOKEN=${token()}\nARC_SHELL_PRINT=...\n`);
      shell.stdout.emit('data', printed({ PATH: '/usr/bin' }));
    });

    expect(result.variables).toEqual({ PATH: '/usr/bin' });
  });

  it('should end and fail a read whose startup files print more than any environment', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');

    const result = await read((shell) => {
      shell.stdout.emit('data', 'x'.repeat(4 * 1024 * 1024));
      shell.stdout.emit('data', 'x');
      shell.stdout.emit('data', printed({ PATH: '/usr/bin' }));
    });

    expect(result).toEqual({ variables: null, commandShell: null, problem: { shell: 'zsh', reason: 'failed' } });
    expect(registry.terminated).toEqual([child as unknown as ChildProcess]);
    expect(warn).toHaveBeenCalledWith('user_shell_read_failed: /bin/zsh printed more than 4194304 characters');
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

  it('should end a shell that takes longer than 10 s with what it started and say it timed out, without waiting for it', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const result = adapter.read();
    await rs.waitFor(() => expect(spawnMock).toHaveBeenCalled());
    child.stdout.emit('data', `Welcome!\n${start()}{"PATH":"/partial"`);

    await rs.advanceTimersByTimeAsync(10_000);

    await expect(result).resolves.toEqual({ variables: null, commandShell: null, problem: { shell: 'zsh', reason: 'timedOut', seconds: 10 } });
    expect(registry.terminated).toEqual([child as unknown as ChildProcess]);
  });

  it('should fail before running the shell when the snapshot folder cannot be made private', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');
    chmodMock.mockRejectedValueOnce(new Error('EPERM'));

    await expect(adapter.read()).resolves.toEqual({ variables: null, commandShell: null, problem: { shell: 'zsh', reason: 'failed' } });
    expect(spawnMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('user_shell_read_failed: EPERM');
  });

  it('should fail the read when the snapshot cannot replace the last one', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');
    renameMock.mockRejectedValueOnce(new Error('EXDEV'));

    const result = await read((shell) => {
      shell.stdout.emit('data', printed({ PATH: '/usr/bin' }));
    });

    expect(result).toEqual({ variables: null, commandShell: null, problem: { shell: 'zsh', reason: 'failed' } });
    expect(warn).toHaveBeenCalledWith('user_shell_read_failed: EXDEV');
  });
});
