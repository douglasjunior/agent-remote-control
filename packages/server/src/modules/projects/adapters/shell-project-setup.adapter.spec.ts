import { StubChildSpawner } from '../../child-processes/testing/stub-child-spawner.js';

import { ShellProjectSetupAdapter } from './shell-project-setup.adapter.js';


describe('ShellProjectSetupAdapter', () => {
  let spawner: StubChildSpawner;
  let adapter: ShellProjectSetupAdapter;

  beforeEach(() => {
    spawner = new StubChildSpawner();
    adapter = new ShellProjectSetupAdapter(spawner);
  });

  it('should run the command through a shell in the folder, with a time limit, and succeed on exit code 0', async () => {
    const run = adapter.run('/workspaces/shop', 'pnpm install');
    spawner.last.emit('close', 0);

    await expect(run).resolves.toEqual({ ok: true });
    expect(spawner.spawned[0]).toMatchObject({
      command: 'pnpm install',
      args: [],
      options: { cwd: '/workspaces/shop', shell: true, timeout: 600_000, env: { CI: 'true' } },
    });
  });

  it('should fail with the end of the output on a non-zero exit code', async () => {
    const run = adapter.run('/workspaces/shop', 'pnpm install');
    spawner.last.stdout.emit('data', Buffer.from('x'.repeat(3_000)));
    spawner.last.stderr.emit('data', Buffer.from('ERR_PNPM_FETCH\n'));
    spawner.last.emit('close', 1);

    const result = await run;

    expect(result).toMatchObject({ ok: false, output: expect.stringMatching(/x+ERR_PNPM_FETCH$/) });
    expect(result.ok === false && result.output).toHaveLength(2_000 - 1);
  });

  it('should name the exit code when the command printed nothing', async () => {
    const run = adapter.run('/workspaces/shop', 'false');
    spawner.last.emit('close', 127);

    await expect(run).resolves.toMatchObject({ ok: false, output: 'Exited with code 127' });
  });

  it('should fail with the message of a process that cannot start', async () => {
    const run = adapter.run('/workspaces/shop', 'pnpm install');
    spawner.last.emit('error', new Error('spawn sh ENOENT'));

    await expect(run).resolves.toMatchObject({ ok: false, output: 'spawn sh ENOENT' });
  });
});
