import { Logger } from '@nestjs/common';
import { EventEmitter } from 'node:events';


import { LoginShellPathSourceAdapter } from './login-shell-path-source.adapter.js';


type ChildLike = EventEmitter & { stdout: EventEmitter & { setEncoding: () => void }; kill: ReturnType<typeof rs.fn> };

let child: ChildLike;

rs.mock('node:child_process', () => ({
  spawn: rs.fn(() => child),
}));

const { spawn } = await import('node:child_process');
const spawnMock = rs.mocked(spawn);

describe('LoginShellPathSourceAdapter', () => {
  const adapter = new LoginShellPathSourceAdapter();
  let warn: ReturnType<typeof rs.spyOn>;

  beforeEach(() => {
    child = Object.assign(new EventEmitter(), {
      stdout: Object.assign(new EventEmitter(), { setEncoding: () => undefined }),
      kill: rs.fn(() => {
        child.emit('close', null);
      }),
    });
    warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    spawnMock.mockClear();
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
    rs.useRealTimers();
  });

  it('should run the login shell with stdin closed and take the last PATH line', async () => {
    rs.stubEnv('SHELL', '/bin/zsh');
    const read = adapter.read();
    child.stdout.emit('data', 'Welcome!\nPATH=/printed/by/rc\nHOME=/home/me\n');
    child.stdout.emit('data', 'PATH=/opt/homebrew/bin:/usr/bin\n');
    child.emit('close', 0);

    await expect(read).resolves.toBe('/opt/homebrew/bin:/usr/bin');
    expect(adapter.windows).toBe(false);
    expect(spawnMock).toHaveBeenCalledWith('/bin/zsh', ['-ilc', 'env'], { stdio: ['ignore', 'pipe', 'ignore'] });
  });

  it('should use /bin/sh without SHELL and answer null when no PATH line comes', async () => {
    rs.stubEnv('SHELL', '');
    const read = adapter.read();
    child.emit('close', 1);

    await expect(read).resolves.toBeNull();
    expect(spawnMock).toHaveBeenCalledWith('/bin/sh', expect.anything(), expect.anything());
  });

  it('should answer null when the shell cannot start', async () => {
    const read = adapter.read();
    child.emit('error', new Error('spawn ENOENT'));

    await expect(read).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith('user_path_read_failed: spawn ENOENT');
  });

  it('should kill a shell that takes longer than 5 s with SIGKILL and answer null', async () => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const read = adapter.read();
    child.stdout.emit('data', 'PATH=/partial\n');

    await rs.advanceTimersByTimeAsync(5_000);

    await expect(read).resolves.toBeNull();
    expect(child.kill).toHaveBeenCalledWith('SIGKILL');
  });
});
