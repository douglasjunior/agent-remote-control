import { EventEmitter } from 'node:events';

import { StubChildEnvironment } from '../../child-processes/testing/stub-child-environment.js';
import { StubChildProcessRegistry } from '../../child-processes/testing/stub-child-process-registry.js';

import { ShellProjectSetupAdapter } from './shell-project-setup.adapter.js';


type ChildProcessLike = EventEmitter & { stdout: EventEmitter; stderr: EventEmitter };

let child: ChildProcessLike;

rs.mock('node:child_process', () => ({
  spawn: rs.fn(() => child),
}));

const { spawn } = await import('node:child_process');
const spawnMock = rs.mocked(spawn);

describe('ShellProjectSetupAdapter', () => {
  const registry = new StubChildProcessRegistry();
  const adapter = new ShellProjectSetupAdapter(new StubChildEnvironment(), registry);

  beforeEach(() => {
    child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
  });

  afterEach(() => {
    spawnMock.mockClear();
  });

  it('should run the command through a shell in the folder and succeed on exit code 0', async () => {
    const run = adapter.run('/workspaces/shop', 'pnpm install');
    child.emit('close', 0);

    await expect(run).resolves.toEqual({ ok: true });
    expect(spawnMock).toHaveBeenCalledWith('pnpm install', expect.objectContaining({ cwd: '/workspaces/shop', shell: true, detached: true, env: { PWD: '/workspaces/shop', CI: 'true' } }));
  });

  it('should register the command as a process group leader, so a shutdown ends it with everything it started', async () => {
    const run = adapter.run('/workspaces/shop', 'pnpm install');
    child.emit('close', 0);
    await run;

    expect(registry.registered.at(-1)).toEqual({ child, registration: { leadsGroup: true } });
  });

  it('should fail with the end of the output on a non-zero exit code', async () => {
    const run = adapter.run('/workspaces/shop', 'pnpm install');
    child.stdout.emit('data', Buffer.from('x'.repeat(3_000)));
    child.stderr.emit('data', Buffer.from('ERR_PNPM_FETCH\n'));
    child.emit('close', 1);

    const result = await run;

    expect(result).toMatchObject({ ok: false, output: expect.stringMatching(/x+ERR_PNPM_FETCH$/) });
    expect(result.ok === false && result.output).toHaveLength(2_000 - 1);
  });

  it('should name the exit code when the command printed nothing', async () => {
    const run = adapter.run('/workspaces/shop', 'false');
    child.emit('close', 127);

    await expect(run).resolves.toMatchObject({ ok: false, output: 'Exited with code 127' });
  });

  it('should fail with the message of a process that cannot start', async () => {
    const run = adapter.run('/workspaces/shop', 'pnpm install');
    child.emit('error', new Error('spawn sh ENOENT'));

    await expect(run).resolves.toMatchObject({ ok: false, output: 'spawn sh ENOENT' });
  });
});
