import { StubChildProcessRegistry } from '../../child-processes/testing/stub-child-process-registry.js';
import { StubChildSpawner } from '../../child-processes/testing/stub-child-spawner.js';

import { previewName, ShellPreviewProcessAdapter } from './shell-preview-process.adapter.js';


const OPTIONS = { folder: '/workspaces/shop', directory: '/workspaces/shop', command: 'pnpm dev -- --port 5200', port: 5200, variables: {} };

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
        env: { HOST: '127.0.0.1', ARC_PREVIEW_NAME: previewName('/workspaces/shop'), PORT: '5200', BROWSER: 'none', FORCE_COLOR: '0', NO_COLOR: '1' },
      },
    });
  });

  it('should give a process without a port of its own none, and the ports of the services it names', () => {
    adapter.start({ folder: '/workspaces/shop/.worktrees/T-1', directory: '/workspaces/shop/.worktrees/T-1', command: 'docker compose up', port: null, servicePorts: { api: 4100, 'admin-api': 4200 }, variables: {} });

    expect(spawner.spawned[0]!.options!.env).toEqual({
      HOST: '127.0.0.1',
      ARC_PREVIEW_NAME: previewName('/workspaces/shop/.worktrees/T-1'),
      ARC_PORT_API: '4100',
      ARC_PORT_ADMIN_API: '4200',
      BROWSER: 'none',
      FORCE_COLOR: '0',
      NO_COLOR: '1',
    });
  });

  it('should give the process the variables it is given', () => {
    adapter.start({ ...OPTIONS, variables: { STRIPE_KEY: 'sk_test', RECAPTCHA_SITE_KEY: 'site' } });

    expect(spawner.spawned[0]!.options!.env).toEqual({
      STRIPE_KEY: 'sk_test',
      RECAPTCHA_SITE_KEY: 'site',
      HOST: '127.0.0.1',
      ARC_PREVIEW_NAME: previewName('/workspaces/shop'),
      PORT: '5200',
      BROWSER: 'none',
      FORCE_COLOR: '0',
      NO_COLOR: '1',
    });
  });

  it('should keep its own variables over a variable of the same name', () => {
    adapter.start({
      ...OPTIONS,
      servicePorts: { api: 4100 },
      variables: { PORT: '1', HOST: '0.0.0.0', ARC_PREVIEW_NAME: 'x', ARC_PORT_API: '2', BROWSER: 'firefox', FORCE_COLOR: '1', NO_COLOR: '0' },
    });

    expect(spawner.spawned[0]!.options!.env).toEqual({
      HOST: '127.0.0.1',
      ARC_PREVIEW_NAME: previewName('/workspaces/shop'),
      PORT: '5200',
      ARC_PORT_API: '4100',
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
    spawner.last.emit('error', Object.assign(new Error('spawn sh ENOENT with s3cret-value'), { code: 'ENOENT' }));
    spawner.last.emit('error', new Error('no code with s3cret-value'));
    spawner.last.emit('close', 0);

    expect(output).toEqual(['ready\n', 'warn\n', 'ENOENT\n', 'UNKNOWN\n']);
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

describe('previewName', () => {
  it('should name a folder after it, with a hash of its path that keeps two folders of the same name apart', () => {
    expect(previewName('/workspaces/shop')).toMatch(/^arc-shop-[0-9a-f]{8}$/);
    expect(previewName('/workspaces/My Shop_2')).toMatch(/^arc-my-shop-2-[0-9a-f]{8}$/);
    expect(previewName('/other/shop')).not.toBe(previewName('/workspaces/shop'));
    expect(previewName('/workspaces/shop')).toBe(previewName('/workspaces/shop'));
    expect(previewName(`/workspaces/${'a'.repeat(31)} b`)).toMatch(new RegExp(`^arc-${'a'.repeat(31)}-[0-9a-f]{8}$`));
  });

  it('should keep the hash alone for a folder whose name has no letter or digit', () => {
    expect(previewName('/workspaces/___')).toMatch(/^arc-[0-9a-f]{8}$/);
  });
});
