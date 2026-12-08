import { Logger } from '@nestjs/common';

import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFolderWatchPort } from '../../workspace/testing/stub-folder-watch.port.js';
import type { PreviewState } from '../models/preview-state.model.js';
import { StubPreviewBundlePort, StubPreviewNetworkPort, StubPreviewProcessPort } from '../testing/stub-preview-ports.js';
import { StubPreviewProxyPort } from '../testing/stub-preview-proxy.js';

import { BUILD_TIMEOUT_MS, DEPENDENCY_MANIFEST_FILES, LOG_BYTES_KEPT, PreviewSessionsService, READY_POLL_INTERVAL_MS, START_TIMEOUT_MS } from './preview-sessions.service.js';


const FOLDER = '/workspaces/shop';
const COMMAND = 'pnpm dev -- --host 127.0.0.1 --port {port} --strictPort';

function failureOf(state: PreviewState) {
  if (state.status !== 'failed') {
    throw new Error(`Expected a failed preview, got ${state.status}`);
  }
  return state;
}

describe('PreviewSessionsService', () => {
  let processes: StubPreviewProcessPort;
  let network: StubPreviewNetworkPort;
  let proxies: StubPreviewProxyPort;
  let bundles: StubPreviewBundlePort;
  let settings: StubRuntimeSettings;
  let folderWatch: StubFolderWatchPort;
  let service: PreviewSessionsService;
  let changes: PreviewState[];

  beforeEach(() => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    processes = new StubPreviewProcessPort();
    network = new StubPreviewNetworkPort();
    proxies = new StubPreviewProxyPort();
    bundles = new StubPreviewBundlePort();
    settings = new StubRuntimeSettings({ PREVIEW_IDLE_TIMEOUT_MS: 10_000 });
    folderWatch = new StubFolderWatchPort();
    service = new PreviewSessionsService(processes, network, proxies, bundles, settings, folderWatch);
    changes = [];
    service.onChange(state => changes.push(state));
  });

  afterEach(() => {
    rs.useRealTimers();
    rs.restoreAllMocks();
  });

  const statuses = () => changes.map(state => state.status);

  async function startRunning(): Promise<void> {
    network.listening.add(5200);
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    await rs.advanceTimersByTimeAsync(0);
  }

  it('should start the command in the folder on a free port and report it starting', async () => {
    const state = await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });

    expect(state).toEqual({ folder: FOLDER, project: 'shop', mode: 'dev', revision: 0, status: 'starting', phase: 'start' });
    expect(processes.started).toHaveLength(1);
    expect(processes.started[0].options).toEqual({ directory: FOLDER, command: 'pnpm dev -- --host 127.0.0.1 --port 5200 --strictPort', port: 5200 });
  });

  it('should report it running at its loopback URL once the port answers', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    await rs.advanceTimersByTimeAsync(READY_POLL_INTERVAL_MS);
    expect(service.state(FOLDER, 'shop').status).toBe('starting');

    network.listening.add(5200);
    await rs.advanceTimersByTimeAsync(READY_POLL_INTERVAL_MS);

    expect(service.state(FOLDER, 'shop')).toEqual({ folder: FOLDER, project: 'shop', mode: 'dev', revision: 0, status: 'running', proxyPort: 5201 });
    expect(statuses()).toEqual(['starting', 'running']);
    expect(service.devPort(FOLDER)).toBe(5200);
    expect(service.bundleDirectory(FOLDER)).toBeUndefined();
  });

  it('should keep one preview per folder and answer a second start with the one it has', async () => {
    await startRunning();

    const again = await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });

    expect(again.status).toBe('running');
    expect(processes.started).toHaveLength(1);
  });

  it('should run the previews of two folders side by side on their own ports', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    await service.start({ folder: '/workspaces/blog', project: 'blog', command: COMMAND });

    expect(processes.started.map(process => process.options.port)).toEqual([5200, 5201]);
  });

  it('should fail with the last lines of the output when the process ends before it answers', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    processes.started[0].print('\u001B[31merror\u001B[0m: port in use\r\nretrying\n');

    processes.started[0].exit(1);

    expect(service.state(FOLDER, 'shop')).toMatchObject({
      folder: FOLDER,
      mode: 'dev',
      revision: 0,
      project: 'shop',
      status: 'failed',
      phase: 'start',
      error: 'The dev server stopped with exit code 1 before the preview was ready',
      logs: ['error: port in use', 'retrying'],
      logsCut: false,
    });
  });

  it('should keep the whole output of a failure within the byte cap, without marking it cut', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    processes.started[0].print(Array.from({ length: 500 }, (_, index) => `line ${index}`).join('\n'));

    processes.started[0].exit(null);

    const state = failureOf(service.state(FOLDER, 'shop'));
    expect(state.logs).toHaveLength(500);
    expect(state.logs[0]).toBe('line 0');
    expect(state.logsCut).toBe(false);
    expect(state.error).toBe('The dev server stopped before the preview was ready');
  });

  it('should keep the tail of an output over the byte cap and mark it cut', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    const line = 'x'.repeat(1_023);
    const total = LOG_BYTES_KEPT / 1_024 + 10;
    for (let index = 0; index < total; index += 1) {
      processes.started[0].print(`${index}${line.slice(String(index).length)}\n`);
    }

    processes.started[0].exit(1);

    const state = failureOf(service.state(FOLDER, 'shop'));
    expect(state.logsCut).toBe(true);
    expect(state.logs).toHaveLength(LOG_BYTES_KEPT / 1_024);
    expect(state.logs.at(-1)?.startsWith(String(total - 1))).toBe(true);
  });

  it('should keep the end of a single line over the byte cap', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    processes.started[0].print(`${'a'.repeat(LOG_BYTES_KEPT)}${'b'.repeat(10)}\n`);

    processes.started[0].exit(1);

    const state = failureOf(service.state(FOLDER, 'shop'));
    expect(state.logsCut).toBe(true);
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toHaveLength(LOG_BYTES_KEPT - 1);
    expect(state.logs[0].endsWith('bbbbbbbbbb')).toBe(true);
  });

  it('should keep the output of each step apart, so a failing dev server shows its own log only', async () => {
    await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
    processes.started[0].print('installed 120 packages');
    processes.started[0].exit(0);
    await rs.waitFor(() => expect(processes.started).toHaveLength(2));

    processes.started[1].print('error: port in use');
    processes.started[1].exit(1);

    expect(failureOf(service.state(FOLDER, 'shop'))).toMatchObject({ phase: 'start', logs: ['error: port in use'] });
  });

  it('should cut a single multibyte line by bytes, on a character boundary', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    processes.started[0].print(`${'€'.repeat(LOG_BYTES_KEPT)}a\n`);

    processes.started[0].exit(1);

    const [line] = failureOf(service.state(FOLDER, 'shop')).logs;
    expect(Buffer.byteLength(line) + 1).toBeLessThanOrEqual(LOG_BYTES_KEPT);
    expect(line).not.toContain('\uFFFD');
    expect(line.startsWith('€')).toBe(true);
    expect(line.endsWith('€a')).toBe(true);
  });

  it('should say which step failed', async () => {
    await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });

    processes.started[0].exit(1);

    expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'failed', phase: 'setup' });
  });

  it('should fail when the dev server ends after it was running', async () => {
    await startRunning();

    processes.started[0].exit(137);

    expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'failed', error: 'The dev server stopped with exit code 137' });
  });

  it('should fail and stop the process when the port never answers', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });

    await rs.advanceTimersByTimeAsync(START_TIMEOUT_MS + READY_POLL_INTERVAL_MS);

    expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'failed', error: 'The dev server did not answer on port 5200 within 60 seconds' });
    expect(processes.started[0].stopped).toBe(true);
  });

  it('should fail when no port can be found', async () => {
    network.findError = new Error('no port');

    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });

    expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'failed', error: 'The preview could not start: no port' });
    expect(processes.started).toHaveLength(0);
  });

  it('should describe a failure that is not an error', async () => {
    network.findError = 'denied' as unknown as Error;

    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });

    expect(failureOf(service.state(FOLDER, 'shop')).error).toBe('The preview could not start: denied');
  });

  it('should start again after a failure', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    processes.started[0].exit(1);

    const state = await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });

    expect(state.status).toBe('starting');
    expect(processes.started).toHaveLength(2);
  });

  it('should stop the process and report it stopped', async () => {
    await startRunning();

    const state = await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');

    expect(state).toEqual({ folder: FOLDER, project: 'shop', mode: 'dev', revision: 0, status: 'stopped', reason: 'idle' });
    expect(processes.started[0].stopped).toBe(true);
    expect(service.state(FOLDER, 'shop').status).toBe('stopped');
    expect(statuses()).toEqual(['starting', 'running', 'stopped']);
  });

  it('should answer a stop of a folder without a preview as stopped, saying nothing', async () => {
    await expect(service.stop(FOLDER, 'shop', 'dev', undefined, 'idle')).resolves.toEqual({ folder: FOLDER, project: 'shop', mode: 'dev', revision: 0, status: 'stopped', reason: 'not-started' });
    expect(changes).toEqual([]);
  });

  it('should say why each stop happened: idle, shutdown with the server, or released with the task folder', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    await service.stop(FOLDER, 'shop', 'dev', undefined, 'released');
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    await service.onModuleDestroy();

    expect(changes.filter(state => state.status === 'stopped').map(state => state.status === 'stopped' && state.reason)).toEqual(['released', 'shutdown']);
    expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'stopped', reason: 'not-started' });
  });

  it('should not report a failure for the exit its own stop caused', async () => {
    await startRunning();

    await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
    processes.started[0].exit(null);

    expect(statuses()).toEqual(['starting', 'running', 'stopped']);
  });

  it('should not start the process of a preview stopped while its port was being found', async () => {
    let release!: () => void;
    network.holdFind = new Promise<void>((resolve) => {
      release = resolve;
    });
    const starting = service.start({ folder: FOLDER, project: 'shop', command: COMMAND });

    await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
    release();
    await starting;

    expect(processes.started).toHaveLength(0);
    expect(service.state(FOLDER, 'shop').status).toBe('stopped');
  });

  it('should not report running for a preview stopped while the port was being probed', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });

    await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
    network.listening.add(5200);
    await rs.advanceTimersByTimeAsync(READY_POLL_INTERVAL_MS);

    expect(statuses()).toEqual(['starting', 'stopped']);
  });

  it('should stop a running preview nobody has asked about for the idle timeout', async () => {
    await startRunning();

    await rs.advanceTimersByTimeAsync(10_000);

    expect(service.state(FOLDER, 'shop').status).toBe('stopped');
    expect(changes.at(-1)).toMatchObject({ status: 'stopped', reason: 'idle' });
    expect(processes.started[0].stopped).toBe(true);
  });

  it('should start the idle time over when someone asks about the preview', async () => {
    await startRunning();
    await rs.advanceTimersByTimeAsync(6_000);

    service.touch(FOLDER);
    await rs.advanceTimersByTimeAsync(6_000);

    expect(service.state(FOLDER, 'shop').status).toBe('running');
    await rs.advanceTimersByTimeAsync(4_000);
    expect(service.state(FOLDER, 'shop').status).toBe('stopped');
  });

  it('should keep a preview running when the idle timeout is 0', async () => {
    settings.set('PREVIEW_IDLE_TIMEOUT_MS', 0);
    await startRunning();

    await rs.advanceTimersByTimeAsync(86_400_000);

    expect(service.state(FOLDER, 'shop').status).toBe('running');
    expect(proxies.started[0]!.options.sessionTtlMs).toBe(86_400_000);
  });

  it('should start the proxy on the address the server listens on', async () => {
    settings.set('HOST', '127.0.0.1');

    await startRunning();

    expect(proxies.started[0]!.options.host).toBe('127.0.0.1');
  });

  it('should ignore a touch of a preview that is not running', async () => {
    service.touch(FOLDER);
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });

    service.touch(FOLDER);

    expect(statuses()).toEqual(['starting']);
  });

  it('should stop every preview when the server shuts down', async () => {
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    await service.start({ folder: '/workspaces/blog', project: 'blog', command: COMMAND });

    await service.onModuleDestroy();

    expect(processes.started.every(process => process.stopped)).toBe(true);
    expect(service.state(FOLDER, 'shop').status).toBe('stopped');
  });

  it('should start nothing once the server is shutting down, whatever stops the previews first', async () => {
    await service.onModuleDestroy();

    const state = await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });

    expect(service.isClosing).toBe(true);
    expect(state).toMatchObject({ status: 'stopped', reason: 'shutdown' });
    expect(processes.started).toHaveLength(0);
  });

  it('should keep telling the others when a listener throws, and stop telling one that left', async () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    service.onChange(() => {
      throw new Error('boom');
    });
    service.onChange(() => {
      throw 'boom';
    });
    const heard: string[] = [];
    const leave = service.onChange(state => heard.push(state.status));

    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    leave();
    await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');

    expect(heard).toEqual(['starting']);
    expect(statuses()).toEqual(['starting', 'stopped']);
    expect(error).toHaveBeenCalledWith('preview_listener_failed: boom');
  });
  describe('a task folder', () => {
    const TASK = { conversationId: 'web-1', taskId: 'T-3' };
    const TASK_FOLDER = '/workspaces/.worktrees/web-1/T-3';

    it('should run beside the project folder and carry its task', async () => {
      await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
      const state = await service.start({ folder: TASK_FOLDER, project: 'shop', task: TASK, command: COMMAND });

      expect(state).toEqual({ folder: TASK_FOLDER, project: 'shop', task: TASK, mode: 'dev', revision: 0, status: 'starting', phase: 'start' });
      expect(processes.started.map(process => process.options.port)).toEqual([5200, 5201]);
      expect(service.state(TASK_FOLDER, 'shop', 'dev', TASK).task).toEqual(TASK);
    });

    it('should answer a stop with the task it was started for', async () => {
      await service.start({ folder: TASK_FOLDER, project: 'shop', task: TASK, command: COMMAND });

      await expect(service.stop(TASK_FOLDER, 'shop', 'dev', TASK, 'idle')).resolves.toMatchObject({ task: TASK, status: 'stopped' });
      await expect(service.stop(TASK_FOLDER, 'shop', 'dev', TASK, 'idle')).resolves.toMatchObject({ task: TASK, status: 'stopped' });
    });
  });

  describe('a bundled preview', () => {
    const BUILD = 'pnpm build';
    const DIST = `${FOLDER}/dist`;
    const request = { folder: FOLDER, project: 'shop', command: BUILD, mode: 'bundled', outputDir: 'dist' } as const;

    it('should run the build and report it running with its first revision once it wrote the entry page', async () => {
      bundles.entries.add(DIST);

      const state = await service.start(request);
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(state.status).toBe('starting');
      expect(processes.started[0].options).toMatchObject({ directory: FOLDER, command: BUILD });
      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ mode: 'bundled', status: 'running', revision: 1 });
      expect(service.bundleDirectory(FOLDER)).toBe(DIST);
      expect(service.devPort(FOLDER)).toBeUndefined();
    });

    it('should keep a dev preview and a bundled one of the same folder apart', async () => {
      await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
      await service.start(request);

      expect(processes.started).toHaveLength(2);
      expect(service.state(FOLDER, 'shop', 'dev').mode).toBe('dev');
      expect(service.state(FOLDER, 'shop', 'bundled').mode).toBe('bundled');
    });

    it('should fail with the output when the build fails', async () => {
      await service.start(request);
      processes.started[0].print('error TS2322');
      processes.started[0].exit(2);

      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ status: 'failed', error: 'The build stopped with exit code 2', logs: ['error TS2322'] });
    });

    it('should fail when a signal ended the build', async () => {
      await service.start(request);
      processes.started[0].exit(null);

      expect(failureOf(service.state(FOLDER, 'shop', 'bundled')).error).toBe('The build stopped');
    });

    it('should fail when the build wrote no entry page', async () => {
      await service.start(request);
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ status: 'failed', error: `The build wrote no index.html in ${DIST}` });
    });

    it('should fail and stop a build that does not end in time', async () => {
      await service.start(request);

      await rs.advanceTimersByTimeAsync(BUILD_TIMEOUT_MS);

      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ status: 'failed', error: 'The build did not end within 10 minutes' });
      expect(processes.started[0].stopped).toBe(true);
    });

    it('should build again on a rebuild and count another revision', async () => {
      bundles.entries.add(DIST);
      await service.start(request);
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      const state = await service.start({ ...request, rebuild: true });
      expect(state.status).toBe('starting');
      expect(state.revision).toBe(1);
      processes.started[1].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started).toHaveLength(2);
      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ status: 'running', revision: 2 });
      expect(service.bundleDirectory(FOLDER)).toBe(DIST);
    });

    it('should not start a second build while one runs, even on a rebuild', async () => {
      await service.start(request);
      await service.start({ ...request, rebuild: true });

      expect(processes.started).toHaveLength(1);
    });

    it('should ignore a build that ends after the preview stopped', async () => {
      bundles.entries.add(DIST);
      await service.start(request);
      await service.stop(FOLDER, 'shop', 'bundled', undefined, 'idle');
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(service.state(FOLDER, 'shop', 'bundled').status).toBe('stopped');
    });

    it('should ignore the end of a build whose preview stopped while the entry page was checked', async () => {
      bundles.entries.add(DIST);
      await service.start(request);
      processes.started[0].exit(0);
      await service.stop(FOLDER, 'shop', 'bundled', undefined, 'idle');
      await rs.advanceTimersByTimeAsync(0);

      expect(changes.map(state => state.status)).toEqual(['starting', 'starting', 'stopped']);
    });

    it('should serve from the folder given when no output folder is set, and stop when idle', async () => {
      bundles.entries.add(DIST);
      await service.start({ folder: FOLDER, project: 'shop', command: BUILD, mode: 'bundled' });
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);
      expect(service.bundleDirectory(FOLDER)).toBe(DIST);

      await rs.advanceTimersByTimeAsync(10_000);

      expect(service.state(FOLDER, 'shop', 'bundled').status).toBe('stopped');
      expect(service.bundleDirectory(FOLDER)).toBeUndefined();
    });
  });

  describe('setup command and working folder', () => {
    it('should run the setup command in runFolder before starting the dev server', async () => {
      network.listening.add(5200);
      const state = await service.start({ folder: FOLDER, runFolder: `${FOLDER}/apps/web`, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });

      expect(state).toMatchObject({ status: 'starting', phase: 'setup' });
      expect(processes.started[0].options).toEqual({ directory: `${FOLDER}/apps/web`, command: 'pnpm install', port: 0 });
      processes.started[0].print('installed');
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started).toHaveLength(2);
      expect(processes.started[1].options).toEqual({ directory: `${FOLDER}/apps/web`, command: 'pnpm dev -- --host 127.0.0.1 --port 5200 --strictPort', port: 5200 });
      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'running', proxyPort: 5201 });
    });

    it('should run the setup command before building a bundled preview', async () => {
      bundles.entries.add(`${FOLDER}/apps/web/dist`);
      await service.start({ folder: FOLDER, runFolder: `${FOLDER}/apps/web`, project: 'shop', setupCommand: 'pnpm install', command: 'pnpm build', mode: 'bundled', outputDir: 'dist' });

      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ status: 'starting', phase: 'setup' });
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ status: 'starting', phase: 'build' });
      processes.started[1].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ status: 'running', revision: 1 });
    });

    it('should fail when the setup command exits non-zero or without a code', async () => {
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      processes.started[0].print('ERR_PNPM');
      processes.started[0].exit(1);
      await rs.advanceTimersByTimeAsync(0);

      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'failed', error: 'The setup command stopped with exit code 1', logs: ['ERR_PNPM'] });

      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      processes.started[1].exit(null);
      await rs.advanceTimersByTimeAsync(0);

      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'failed', error: 'The setup command stopped' });
    });

    it('should fail and stop the process when the setup command times out', async () => {
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });

      await rs.advanceTimersByTimeAsync(BUILD_TIMEOUT_MS);

      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'failed', error: 'The setup command did not end within 10 minutes' });
      expect(processes.started[0].stopped).toBe(true);
    });

    it('should not start the dev server if stopped while setup runs', async () => {
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });

      await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started).toHaveLength(1);
      expect(service.state(FOLDER, 'shop').status).toBe('stopped');
    });

    it('should fail cleanly when processes.start throws during setup or build and allow a later start', async () => {
      const startSpy = rs.spyOn(processes, 'start');
      startSpy.mockImplementationOnce(() => {
        throw new Error('spawn failed');
      });
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'failed', error: 'The preview could not start: spawn failed' });

      startSpy.mockImplementationOnce(() => {
        throw 'spawn denied';
      });
      await service.start({ folder: FOLDER, project: 'shop', command: 'pnpm build', mode: 'bundled' });
      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ status: 'failed', error: 'The preview could not start: spawn denied' });

      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'starting', phase: 'setup' });
    });

    it('should serialize concurrent setups for the same runFolder across dev and bundled modes', async () => {
      network.listening.add(5200);
      bundles.entries.add(`${FOLDER}/dist`);

      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND, mode: 'dev' });
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: 'pnpm build', mode: 'bundled' });

      expect(processes.started).toHaveLength(1);
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started).toHaveLength(3);
      expect(service.state(FOLDER, 'shop', 'dev')).toMatchObject({ status: 'running' });
      processes.started.find(process => process.options.command === 'pnpm build')!.exit(0);
      await rs.advanceTimersByTimeAsync(0);
      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ status: 'running', revision: 1 });
    });

    it('should fail waiting sessions when the shared setup fails', async () => {
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND, mode: 'dev' });
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: 'pnpm build', mode: 'bundled' });

      processes.started[0].print('install error');
      processes.started[0].exit(1);
      await rs.advanceTimersByTimeAsync(0);

      expect(service.state(FOLDER, 'shop', 'dev')).toMatchObject({ status: 'failed', error: 'The setup command stopped with exit code 1', logs: ['install error'] });
      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ status: 'failed', error: 'The setup command stopped with exit code 1', logs: ['install error'] });
    });

    it('should let a waiting session run setup itself if the first session is stopped, and ignore a stopped waiter', async () => {
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND, mode: 'dev' });
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: 'pnpm build', mode: 'bundled' });

      await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started).toHaveLength(2);
      expect(service.state(FOLDER, 'shop', 'bundled')).toMatchObject({ status: 'starting', phase: 'setup' });

      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND, mode: 'dev' });
      await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
      processes.started[1].exit(0);
      await rs.advanceTimersByTimeAsync(0);
      expect(service.state(FOLDER, 'shop', 'dev').status).toBe('stopped');
    });

    it('should wait for the stopping setup process to finish before a waiting session starts its own setup', async () => {
      let releaseStop!: () => void;
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND, mode: 'dev' });
      processes.started[0].stop = () => new Promise<void>((resolve) => {
        releaseStop = resolve;
      });
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: 'pnpm build', mode: 'bundled' });

      const stopping = service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
      await rs.advanceTimersByTimeAsync(0);
      expect(processes.started).toHaveLength(1);

      releaseStop();
      await stopping;
      await rs.advanceTimersByTimeAsync(0);
      expect(processes.started).toHaveLength(2);
    });

    it('should not call stop on a setup process that already exited', async () => {
      let releasePort!: (port: number) => void;
      rs.spyOn(network, 'findFreePort').mockImplementationOnce(() => new Promise((resolve) => {
        releasePort = resolve;
      }));
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND, mode: 'dev' });
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
      releasePort(5200);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started[0].stopped).toBe(false);
    });

    it('should rerun setup and restart the dev server when watched dependency files change', async () => {
      network.listening.add(5200);
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND, preferredPort: 5200 });
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'running', proxyPort: 5201 });
      expect(folderWatch.watchers).toHaveLength(1);
      expect(folderWatch.watchers[0]).toMatchObject({ folder: FOLDER, files: DEPENDENCY_MANIFEST_FILES, closed: false });

      folderWatch.trigger(FOLDER);
      await rs.advanceTimersByTimeAsync(0);
      expect(processes.started[1].stopped).toBe(false);
      expect(processes.started).toHaveLength(2);

      folderWatch.fingerprints.set(FOLDER, 'fp-updated');
      folderWatch.trigger(FOLDER);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started[1].stopped).toBe(true);
      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'starting', phase: 'setup' });
      expect(processes.started).toHaveLength(3);
      expect(processes.started[2].options).toEqual({ directory: FOLDER, command: 'pnpm install', port: 0 });

      folderWatch.fingerprints.set(FOLDER, 'fp-updated-twice');
      folderWatch.trigger(FOLDER);
      expect(processes.started).toHaveLength(3);

      processes.started[2].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started).toHaveLength(4);
      expect(processes.started[3].options).toEqual({ directory: FOLDER, command: 'pnpm install', port: 0 });
      processes.started[3].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started).toHaveLength(5);
      expect(processes.started[4].options.port).toBe(5200);
      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'running', proxyPort: 5201 });

      await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
      expect(folderWatch.watchers[0].closed).toBe(true);
    });

    it('should not watch dependency files without a setup command or in bundled mode', async () => {
      network.listening.add(5200);
      bundles.entries.add(`${FOLDER}/dist`);

      await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
      await rs.advanceTimersByTimeAsync(0);
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: 'pnpm build', mode: 'bundled' });
      processes.started[1].exit(0);
      await rs.advanceTimersByTimeAsync(0);
      processes.started[2].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(folderWatch.watchers).toHaveLength(0);
    });

    it('should stop watching when a session fails, stops for idle, or stops during a dependency restart', async () => {
      network.listening.add(5200);
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);
      expect(folderWatch.watchers[0].closed).toBe(false);

      processes.started[1].exit(1);
      expect(folderWatch.watchers[0].closed).toBe(true);

      let releaseStop!: () => void;
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      processes.started[2].exit(0);
      await rs.advanceTimersByTimeAsync(0);
      processes.started[3].stop = () => new Promise<void>((resolve) => {
        releaseStop = resolve;
      });
      folderWatch.fingerprints.set(FOLDER, 'fp-v2');
      folderWatch.trigger(FOLDER);
      await rs.advanceTimersByTimeAsync(0);

      await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
      releaseStop();
      await rs.advanceTimersByTimeAsync(0);
      expect(processes.started).toHaveLength(4);
      expect(folderWatch.watchers[1].closed).toBe(true);
    });

    it('should rerun setup before starting the dev server when dependency files change during initial setup', async () => {
      network.listening.add(5200);
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      expect(processes.started).toHaveLength(1);

      folderWatch.fingerprints.set(FOLDER, 'fp-changed-during-setup');
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started).toHaveLength(2);
      expect(processes.started[1].options.command).toBe('pnpm install');
      processes.started[1].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started).toHaveLength(3);
      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'running', proxyPort: 5201 });
    });

    it('should watch both the project root and workingDir in a monorepo', async () => {
      const runFolder = `${FOLDER}/apps/web`;
      network.listening.add(5200);
      await service.start({ folder: FOLDER, runFolder, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      expect(folderWatch.watchers.map(watcher => watcher.folder)).toEqual([FOLDER, runFolder]);

      folderWatch.fingerprints.set(FOLDER, 'fp-root-changed');
      folderWatch.trigger(FOLDER);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started[1].stopped).toBe(true);
      expect(processes.started).toHaveLength(3);
      processes.started[2].exit(0);
      await rs.advanceTimersByTimeAsync(0);
      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'running' });

      await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
      expect(folderWatch.watchers.every(watcher => watcher.closed)).toBe(true);
    });

    it('should fail the session if a dependency-triggered restart throws', async () => {
      network.listening.add(5200);
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      rs.spyOn(folderWatch, 'fingerprint').mockRejectedValueOnce(new Error('io failed'));
      folderWatch.trigger(FOLDER);
      await rs.advanceTimersByTimeAsync(0);

      expect(service.state(FOLDER, 'shop')).toMatchObject({
        status: 'failed',
        error: 'The preview could not restart after dependency changes: io failed',
      });
      expect(folderWatch.watchers[0].closed).toBe(true);
    });

    it('should not start setup or the dev server if stopped while capturing the dependency fingerprint', async () => {
      let releaseInitial!: (value: string) => void;
      let releasePostSetup!: (value: string) => void;
      const fpSpy = rs.spyOn(folderWatch, 'fingerprint');
      fpSpy.mockImplementationOnce(() => new Promise((resolve) => {
        releaseInitial = resolve;
      }));

      const starting = service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
      releaseInitial('fp-1');
      await starting;
      expect(processes.started).toHaveLength(0);

      fpSpy.mockResolvedValueOnce('fp-1');
      fpSpy.mockImplementationOnce(() => new Promise((resolve) => {
        releasePostSetup = resolve;
      }));
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
      releasePostSetup('fp-1');
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started).toHaveLength(1);
    });

    it('should ignore a late watcher callback after the session has stopped', async () => {
      let capturedCallback: ((files: readonly string[]) => void) | undefined;
      rs.spyOn(folderWatch, 'watch').mockImplementationOnce((_folder, _files, onChange) => {
        capturedCallback = onChange;
        return () => undefined;
      });
      network.listening.add(5200);
      await service.start({ folder: FOLDER, project: 'shop', setupCommand: 'pnpm install', command: COMMAND });
      processes.started[0].exit(0);
      await rs.advanceTimersByTimeAsync(0);

      await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
      capturedCallback?.(['package.json']);
      await rs.advanceTimersByTimeAsync(0);

      expect(processes.started).toHaveLength(2);
    });

    it('should log and continue when saving the allocated preview port fails', async () => {
      const warnSpy = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      network.listening.add(5200);
      await service.start({
        folder: FOLDER,
        project: 'shop',
        command: COMMAND,
        onPortAllocated: async () => {
          throw new Error('disk full');
        },
      });
      await rs.advanceTimersByTimeAsync(0);

      expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'running', proxyPort: 5201 });
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('preview_port_save_failed: disk full'));
    });
  });

  it('should issue proxy tickets while running, reset idle on proxy activity, and close the proxy on stop or failure', async () => {
    expect(service.issueProxyTicket(FOLDER, '192.168.0.2')).toBeUndefined();

    await startRunning();
    const ticket = service.issueProxyTicket(FOLDER, '192.168.0.2');
    expect(ticket).toEqual({ proxyPort: 5201, ticket: 'ticket-5201-1' });
    expect(proxies.started[0]!.hosts).toEqual(['192.168.0.2']);
    expect(proxies.started[0]!.options.sessionTtlMs).toBe(10_000);

    await rs.advanceTimersByTimeAsync(9_000);
    proxies.started[0]!.options.onActivity();
    await rs.advanceTimersByTimeAsync(2_000);
    expect(service.state(FOLDER, 'shop').status).toBe('running');

    await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
    expect(proxies.started[0]!.closed).toBe(true);
    expect(service.issueProxyTicket(FOLDER, '192.168.0.2')).toBeUndefined();

    proxies.nextError = new Error('bind failed');
    const restarted = await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    network.listening.add(processes.started.at(-1)!.options.port);
    await rs.advanceTimersByTimeAsync(READY_POLL_INTERVAL_MS);
    expect(restarted.status).toBe('starting');
    expect(service.state(FOLDER, 'shop')).toMatchObject({
      status: 'failed',
      error: 'The preview proxy could not start: bind failed',
    });
  });

  it('should close a newly started proxy if the session stopped while the proxy was binding', async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const originalStart = proxies.start.bind(proxies);
    rs.spyOn(proxies, 'start').mockImplementationOnce(async (options) => {
      const proxy = await originalStart(options);
      await held;
      return proxy;
    });

    network.listening.add(5200);
    await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
    await rs.advanceTimersByTimeAsync(0);
    await service.stop(FOLDER, 'shop', 'dev', undefined, 'idle');
    release();
    await rs.advanceTimersByTimeAsync(0);

    expect(proxies.started[0]!.closed).toBe(true);
  });

  describe('duringRelease', () => {
    it('should stop and await dev and bundled previews before work, block starts during work, and unblock after resolve or reject', async () => {
      network.listening.add(5200);
      bundles.entries.add(`${FOLDER}/dist`);
      await service.start({ folder: FOLDER, project: 'shop', command: COMMAND, mode: 'dev' });
      await service.start({ folder: FOLDER, project: 'shop', command: 'pnpm build', mode: 'bundled' });
      await rs.advanceTimersByTimeAsync(0);

      let releaseDevStop!: () => void;
      const devStopGate = new Promise<void>((resolve) => {
        releaseDevStop = resolve;
      });
      rs.spyOn(processes.started[0]!, 'stop').mockImplementationOnce(async () => {
        await devStopGate;
        processes.started[0]!.stopped = true;
      });

      const order: string[] = [];
      let releaseWork!: () => void;
      const workGate = new Promise<void>((resolve) => {
        releaseWork = resolve;
      });
      const releasePromise = service.duringRelease(FOLDER, async () => {
        order.push('work-start');
        await workGate;
        order.push('work-end');
        return { released: false };
      });

      await rs.advanceTimersByTimeAsync(0);
      expect(order).toEqual([]);
      expect(service.isReleasing(FOLDER)).toBe(true);

      releaseDevStop();
      await rs.waitFor(() => expect(order).toEqual(['work-start']));
      expect(processes.started[0]!.stopped).toBe(true);
      expect(processes.started[1]!.stopped).toBe(true);

      const blocked = await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
      expect(blocked).toEqual({ folder: FOLDER, project: 'shop', mode: 'dev', revision: 0, status: 'stopped', reason: 'released' });
      expect(processes.started).toHaveLength(2);

      releaseWork();
      await expect(releasePromise).resolves.toEqual({ released: false });
      expect(service.isReleasing(FOLDER)).toBe(false);

      await expect(service.duringRelease(FOLDER, async () => {
        throw new Error('release failed');
      })).rejects.toThrow('release failed');
      expect(service.isReleasing(FOLDER)).toBe(false);

      await service.start({ folder: FOLDER, project: 'shop', command: COMMAND });
      expect(processes.started).toHaveLength(3);
    });

    it('should report the stopped previews as released when the folder was removed, and only those that ran', async () => {
      await service.start({ folder: FOLDER, project: 'shop', command: COMMAND, mode: 'dev' });
      const heard: unknown[] = [];
      service.onChange(state => heard.push(state));

      await service.duringRelease(FOLDER, async () => ({ released: true }));

      expect(heard).toEqual([
        expect.objectContaining({ mode: 'dev', status: 'stopped', reason: 'idle' }),
        expect.objectContaining({ mode: 'dev', status: 'stopped', reason: 'released' }),
      ]);
    });

    it('should report the stopped previews as idle again, after the block ends, when the folder stays or the work fails', async () => {
      await service.start({ folder: FOLDER, project: 'shop', command: COMMAND, mode: 'dev' });
      const heard: { reason: string; releasing: boolean }[] = [];
      service.onChange((state) => {
        if (state.status === 'stopped') {
          heard.push({ reason: state.reason, releasing: service.isReleasing(FOLDER) });
        }
      });

      await service.duringRelease(FOLDER, async () => ({ released: false }));
      await service.start({ folder: FOLDER, project: 'shop', command: COMMAND, mode: 'dev' });
      await expect(service.duringRelease(FOLDER, async () => {
        throw new Error('release failed');
      })).rejects.toThrow('release failed');

      expect(heard).toEqual([
        { reason: 'idle', releasing: true },
        { reason: 'idle', releasing: false },
        { reason: 'idle', releasing: true },
        { reason: 'idle', releasing: false },
      ]);
    });

    it('should stay blocked until overlapping duringRelease calls all finish', async () => {
      let releaseFirst!: () => void;
      const firstGate = new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      let releaseSecond!: () => void;
      const secondGate = new Promise<void>((resolve) => {
        releaseSecond = resolve;
      });

      const first = service.duringRelease(FOLDER, () => firstGate.then(() => ({ released: false })));
      const second = service.duringRelease(FOLDER, () => secondGate.then(() => ({ released: false })));
      await rs.advanceTimersByTimeAsync(0);
      expect(service.isReleasing(FOLDER)).toBe(true);

      releaseFirst();
      await first;
      expect(service.isReleasing(FOLDER)).toBe(true);

      releaseSecond();
      await second;
      expect(service.isReleasing(FOLDER)).toBe(false);
    });
  });
});
