import { StubChildProcessRegistry } from '../../child-processes/testing/stub-child-process-registry.js';
import { StubChildSpawner } from '../../child-processes/testing/stub-child-spawner.js';

import { ShellPreviewProcessAdapter } from './shell-preview-process.adapter.js';


const OPTIONS = { directory: '/workspaces/shop', command: 'pnpm dev -- --port 5200', port: 5200 };

describe('ShellPreviewProcessAdapter', () => {
  let spawner: StubChildSpawner;
  let registry: StubChildProcessRegistry;
  let adapter: ShellPreviewProcessAdapter;

  beforeEach(() => {
    spawner = new StubChildSpawner();
    registry = new StubChildProcessRegistry();
    adapter = new ShellPreviewProcessAdapter(spawner, registry);
  });

  it('should run the command through a shell in the folder, bound to the loopback host', () => {
    adapter.start(OPTIONS);

    expect(spawner.spawned[0]).toMatchObject({
      command: 'pnpm dev -- --port 5200',
      args: [],
      options: {
        cwd: '/workspaces/shop',
        shell: true,
        env: { HOST: '127.0.0.1', PORT: '5200', BROWSER: 'none', FORCE_COLOR: '0', NO_COLOR: '1' },
      },
    });
  });

  it('should give a process without a port of its own none, and the ports of the services it names', () => {
    adapter.start({ directory: '/workspaces/shop', command: 'docker compose up', port: null, servicePorts: { api: 4100, 'admin-api': 4200 } });

    expect(spawner.spawned[0]!.options!.env).toEqual({
      HOST: '127.0.0.1',
      ARC_PORT_API: '4100',
      ARC_PORT_ADMIN_API: '4200',
      BROWSER: 'none',
      FORCE_COLOR: '0',
      NO_COLOR: '1',
    });
  });

  it('should pass on what the process prints and how it ends', () => {
    const preview = adapter.start(OPTIONS);
    const output: string[] = [];
    const exits: (number | null)[] = [];
    preview.onOutput(text => output.push(text));
    preview.onExit(code => exits.push(code));

    spawner.last.stdout.emit('data', Buffer.from('ready\n'));
    spawner.last.stderr.emit('data', Buffer.from('warn\n'));
    spawner.last.emit('error', new Error('spawn sh ENOENT'));
    spawner.last.emit('close', 0);

    expect(output).toEqual(['ready\n', 'warn\n', 'spawn sh ENOENT\n']);
    expect(exits).toEqual([0]);
  });

  it('should end the process and everything it started when stopped, and resolve once it closed', async () => {
    const preview = adapter.start(OPTIONS);

    const stopping = preview.stop();
    expect(registry.terminated).toEqual([spawner.last]);
    spawner.last.emit('close', null);

    await expect(stopping).resolves.toBeUndefined();
  });
});
