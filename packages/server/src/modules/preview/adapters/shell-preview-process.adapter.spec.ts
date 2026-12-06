import { EventEmitter } from 'node:events';

import { StubChildEnvironment } from '../../child-processes/testing/stub-child-environment.js';
import { StubChildProcessRegistry } from '../../child-processes/testing/stub-child-process-registry.js';

import { ShellPreviewProcessAdapter } from './shell-preview-process.adapter.js';


type FakeChild = EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; pid: number };

let child: FakeChild;

rs.mock('node:child_process', () => ({
  spawn: rs.fn(() => child),
}));

const { spawn } = await import('node:child_process');
const spawnMock = rs.mocked(spawn);
const OPTIONS = { directory: '/workspaces/shop', command: 'pnpm dev -- --port 5200', port: 5200 };

describe('ShellPreviewProcessAdapter', () => {
  const registry = new StubChildProcessRegistry();
  const adapter = new ShellPreviewProcessAdapter(new StubChildEnvironment(), registry);

  beforeEach(() => {
    child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 4321 });
    registry.registered.length = 0;
    registry.terminated.length = 0;
  });

  afterEach(() => {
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

  it('should register the process as a group leader, so a shutdown of the server ends it with everything it started', () => {
    adapter.start(OPTIONS);

    expect(registry.registered).toEqual([{ child, registration: { leadsGroup: true } }]);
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

  it('should end the process and everything it started when stopped, and resolve once it closed', async () => {
    const preview = adapter.start(OPTIONS);

    const stopping = preview.stop();
    expect(registry.terminated).toEqual([child]);
    child.emit('close', null);

    await expect(stopping).resolves.toBeUndefined();
  });
});
