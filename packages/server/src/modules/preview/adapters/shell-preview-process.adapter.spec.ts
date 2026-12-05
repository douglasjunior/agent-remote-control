import { EventEmitter } from 'node:events';

import { StubChildEnvironment } from '../../child-processes/testing/stub-child-environment.js';

import { ShellPreviewProcessAdapter } from './shell-preview-process.adapter.js';


type FakeChild = EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; pid?: number; kill: (signal: string) => void };

let child: FakeChild;
let childKills: string[];

let processTable: string | Error;

rs.mock('node:child_process', () => ({
  spawn: rs.fn(() => child),
  execFileSync: rs.fn(() => {
    if (processTable instanceof Error) {
      throw processTable;
    }
    return processTable;
  }),
}));

const { spawn } = await import('node:child_process');
const spawnMock = rs.mocked(spawn);
const OPTIONS = { directory: '/workspaces/shop', command: 'pnpm dev -- --port 5200', port: 5200 };

describe('ShellPreviewProcessAdapter', () => {
  const adapter = new ShellPreviewProcessAdapter(new StubChildEnvironment());
  let signals: { pid: number; signal: string }[];

  beforeEach(() => {
    childKills = [];
    processTable = '';
    child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      pid: 4321,
      kill: (signal: string) => void childKills.push(signal),
    });
    signals = [];
    rs.spyOn(process, 'kill').mockImplementation(((pid: number, signal: string) => {
      signals.push({ pid, signal });
      return true;
    }) as typeof process.kill);
  });

  afterEach(() => {
    rs.useRealTimers();
    rs.restoreAllMocks();
    spawnMock.mockClear();
  });

  it('should run the command through a shell in the folder, as a process group leader bound to the loopback host', () => {
    adapter.start(OPTIONS);

    expect(spawnMock).toHaveBeenCalledWith('pnpm dev -- --port 5200', expect.objectContaining({
      cwd: '/workspaces/shop',
      shell: true,
      detached: true,
      env: expect.objectContaining({ PWD: '/workspaces/shop', HOST: '127.0.0.1', PORT: '5200', BROWSER: 'none' }),
    }));
  });

  it('should pass on what the process prints and how it ends', () => {
    const preview = adapter.start(OPTIONS);
    const output: string[] = [];
    const exits: (number | null)[] = [];
    preview.onOutput(text => output.push(text));
    preview.onExit(code => exits.push(code));

    child.stdout.emit('data', Buffer.from('ready\n'));
    child.stderr.emit('data', Buffer.from('warn\n'));
    child.emit('error', new Error('spawn sh ENOENT'));
    child.emit('close', 0);

    expect(output).toEqual(['ready\n', 'warn\n', 'spawn sh ENOENT\n']);
    expect(exits).toEqual([0]);
  });

  it('should end the whole process group when stopped, and resolve once it closed', async () => {
    const preview = adapter.start(OPTIONS);

    const stopping = preview.stop();
    expect(signals).toEqual([{ pid: -4321, signal: 'SIGTERM' }]);
    child.emit('close', null);

    await expect(stopping).resolves.toBeUndefined();
  });

  it('should also signal the groups the descendants started, before the group of the shell, and only those', async () => {
    processTable = [
      ' 4321  100 4321',
      ' 4322 4321 4321',
      ' 4330 4322 4330',
      ' 4331 4330 4330',
      ' 4340 4331 4340',
      ' 9000  100 9000',
      'garbage',
    ].join('\n');
    const preview = adapter.start(OPTIONS);

    const stopped = preview.stop();
    child.emit('close', null);
    await stopped;

    expect(signals).toEqual([
      { pid: -4330, signal: 'SIGTERM' },
      { pid: -4340, signal: 'SIGTERM' },
      { pid: -4321, signal: 'SIGTERM' },
    ]);
  });

  it('should signal the group of the shell alone when the process table cannot be read, and skip a group already gone', async () => {
    processTable = new Error('ps not found');
    const preview = adapter.start(OPTIONS);

    const stopped = preview.stop();
    child.emit('close', null);
    await stopped;

    expect(signals).toEqual([{ pid: -4321, signal: 'SIGTERM' }]);

    processTable = ' 4321 100 4321\n 4330 4321 4330';
    rs.mocked(process.kill).mockImplementation(((pid: number) => {
      if (pid === -4330) {
        throw new Error('ESRCH');
      }
      return true;
    }) as typeof process.kill);
    const again = adapter.start(OPTIONS);
    const stoppedAgain = again.stop();
    child.emit('close', null);
    await expect(stoppedAgain).resolves.toBeUndefined();
  });

  it('should kill the group when it ignores the first signal for too long', async () => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const preview = adapter.start(OPTIONS);

    const stopping = preview.stop();
    await rs.advanceTimersByTimeAsync(5_000);
    child.emit('close', null);
    await stopping;

    expect(signals.map(sent => sent.signal)).toEqual(['SIGTERM', 'SIGKILL']);
  });

  it('should resolve a stop of a process that already ended, without signalling', async () => {
    const preview = adapter.start(OPTIONS);
    child.emit('close', 1);

    await expect(preview.stop()).resolves.toBeUndefined();
    expect(signals).toEqual([]);
  });

  it('should ignore a group that is already gone', async () => {
    rs.spyOn(process, 'kill').mockImplementation(() => {
      throw new Error('ESRCH');
    });
    const preview = adapter.start(OPTIONS);

    const stopping = preview.stop();
    child.emit('close', null);

    await expect(stopping).resolves.toBeUndefined();
  });

  it('should signal the child itself when it has no pid', async () => {
    child.pid = undefined;
    const preview = adapter.start(OPTIONS);

    const stopping = preview.stop();
    child.emit('close', null);
    await stopping;

    expect(childKills).toEqual(['SIGTERM']);
  });

  it('should kill the group if the server exits while the preview runs, and stop watching once it ended', () => {
    const once = rs.spyOn(process, 'once').mockImplementation(() => process);
    const off = rs.spyOn(process, 'off').mockImplementation(() => process);
    adapter.start(OPTIONS);
    const onExit = once.mock.calls.find(([event]) => event === 'exit')?.[1] as () => void;

    onExit();
    child.emit('close', 0);

    expect(signals).toEqual([{ pid: -4321, signal: 'SIGKILL' }]);
    expect(off).toHaveBeenCalledWith('exit', onExit);
  });
});
