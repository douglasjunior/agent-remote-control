import { Logger } from '@nestjs/common';

import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import type { PreviewState } from '../models/preview-state.model.js';
import { StubPreviewNetworkPort, StubPreviewProcessPort } from '../testing/stub-preview-ports.js';

import { PreviewSessionsService, READY_POLL_INTERVAL_MS, START_TIMEOUT_MS } from './preview-sessions.service.js';


const FOLDER = '/workspaces/shop';
const COMMAND = 'pnpm dev -- --host 127.0.0.1 --port {port} --strictPort';

describe('PreviewSessionsService', () => {
  let processes: StubPreviewProcessPort;
  let network: StubPreviewNetworkPort;
  let settings: StubRuntimeSettings;
  let service: PreviewSessionsService;
  let changes: PreviewState[];

  beforeEach(() => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    processes = new StubPreviewProcessPort();
    network = new StubPreviewNetworkPort();
    settings = new StubRuntimeSettings({ PREVIEW_IDLE_TIMEOUT_MS: 10_000 });
    service = new PreviewSessionsService(processes, network, settings);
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
    await service.start(FOLDER, 'shop', COMMAND);
    await rs.advanceTimersByTimeAsync(0);
  }

  it('should start the command in the folder on a free port and report it starting', async () => {
    const state = await service.start(FOLDER, 'shop', COMMAND);

    expect(state).toEqual({ folder: FOLDER, project: 'shop', status: 'starting' });
    expect(processes.started).toHaveLength(1);
    expect(processes.started[0].options).toEqual({ directory: FOLDER, command: 'pnpm dev -- --host 127.0.0.1 --port 5200 --strictPort', port: 5200 });
  });

  it('should report it running at its loopback URL once the port answers', async () => {
    await service.start(FOLDER, 'shop', COMMAND);
    await rs.advanceTimersByTimeAsync(READY_POLL_INTERVAL_MS);
    expect(service.state(FOLDER, 'shop').status).toBe('starting');

    network.listening.add(5200);
    await rs.advanceTimersByTimeAsync(READY_POLL_INTERVAL_MS);

    expect(service.state(FOLDER, 'shop')).toEqual({ folder: FOLDER, project: 'shop', status: 'running', url: 'http://127.0.0.1:5200' });
    expect(statuses()).toEqual(['starting', 'running']);
  });

  it('should keep one preview per folder and answer a second start with the one it has', async () => {
    await startRunning();

    const again = await service.start(FOLDER, 'shop', COMMAND);

    expect(again.status).toBe('running');
    expect(processes.started).toHaveLength(1);
  });

  it('should run the previews of two folders side by side on their own ports', async () => {
    await service.start(FOLDER, 'shop', COMMAND);
    await service.start('/workspaces/blog', 'blog', COMMAND);

    expect(processes.started.map(process => process.options.port)).toEqual([5200, 5201]);
  });

  it('should fail with the last lines of the output when the process ends before it answers', async () => {
    await service.start(FOLDER, 'shop', COMMAND);
    processes.started[0].print('\u001B[31merror\u001B[0m: port in use\r\nretrying\n');

    processes.started[0].exit(1);

    expect(service.state(FOLDER, 'shop')).toEqual({
      folder: FOLDER,
      project: 'shop',
      status: 'failed',
      error: 'The dev server stopped with exit code 1 before the preview was ready',
      logs: ['error: port in use', 'retrying'],
    });
  });

  it('should keep only the last twenty lines of a long output', async () => {
    await service.start(FOLDER, 'shop', COMMAND);
    processes.started[0].print(Array.from({ length: 50 }, (_, index) => `line ${index}`).join('\n'));

    processes.started[0].exit(null);

    const state = service.state(FOLDER, 'shop');
    expect(state.logs).toHaveLength(20);
    expect(state.logs?.at(-1)).toBe('line 49');
    expect(state.error).toBe('The dev server stopped before the preview was ready');
  });

  it('should fail when the dev server ends after it was running', async () => {
    await startRunning();

    processes.started[0].exit(137);

    expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'failed', error: 'The dev server stopped with exit code 137' });
  });

  it('should fail and stop the process when the port never answers', async () => {
    await service.start(FOLDER, 'shop', COMMAND);

    await rs.advanceTimersByTimeAsync(START_TIMEOUT_MS + READY_POLL_INTERVAL_MS);

    expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'failed', error: 'The dev server did not answer on port 5200 within 60 seconds' });
    expect(processes.started[0].stopped).toBe(true);
  });

  it('should fail when no port can be found', async () => {
    network.findError = new Error('no port');

    await service.start(FOLDER, 'shop', COMMAND);

    expect(service.state(FOLDER, 'shop')).toMatchObject({ status: 'failed', error: 'The preview could not start: no port' });
    expect(processes.started).toHaveLength(0);
  });

  it('should describe a failure that is not an error', async () => {
    network.findError = 'denied' as unknown as Error;

    await service.start(FOLDER, 'shop', COMMAND);

    expect(service.state(FOLDER, 'shop').error).toBe('The preview could not start: denied');
  });

  it('should start again after a failure', async () => {
    await service.start(FOLDER, 'shop', COMMAND);
    processes.started[0].exit(1);

    const state = await service.start(FOLDER, 'shop', COMMAND);

    expect(state.status).toBe('starting');
    expect(processes.started).toHaveLength(2);
  });

  it('should stop the process and report it stopped', async () => {
    await startRunning();

    const state = await service.stop(FOLDER, 'shop');

    expect(state).toEqual({ folder: FOLDER, project: 'shop', status: 'stopped' });
    expect(processes.started[0].stopped).toBe(true);
    expect(service.state(FOLDER, 'shop').status).toBe('stopped');
    expect(statuses()).toEqual(['starting', 'running', 'stopped']);
  });

  it('should answer a stop of a folder without a preview as stopped, saying nothing', async () => {
    await expect(service.stop(FOLDER, 'shop')).resolves.toEqual({ folder: FOLDER, project: 'shop', status: 'stopped' });
    expect(changes).toEqual([]);
  });

  it('should not report a failure for the exit its own stop caused', async () => {
    await startRunning();

    await service.stop(FOLDER, 'shop');
    processes.started[0].exit(null);

    expect(statuses()).toEqual(['starting', 'running', 'stopped']);
  });

  it('should not start the process of a preview stopped while its port was being found', async () => {
    let release!: () => void;
    network.holdFind = new Promise<void>((resolve) => {
      release = resolve;
    });
    const starting = service.start(FOLDER, 'shop', COMMAND);

    await service.stop(FOLDER, 'shop');
    release();
    await starting;

    expect(processes.started).toHaveLength(0);
    expect(service.state(FOLDER, 'shop').status).toBe('stopped');
  });

  it('should not report running for a preview stopped while the port was being probed', async () => {
    await service.start(FOLDER, 'shop', COMMAND);

    await service.stop(FOLDER, 'shop');
    network.listening.add(5200);
    await rs.advanceTimersByTimeAsync(READY_POLL_INTERVAL_MS);

    expect(statuses()).toEqual(['starting', 'stopped']);
  });

  it('should stop a running preview nobody has asked about for the idle timeout', async () => {
    await startRunning();

    await rs.advanceTimersByTimeAsync(10_000);

    expect(service.state(FOLDER, 'shop').status).toBe('stopped');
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
  });

  it('should ignore a touch of a preview that is not running', async () => {
    service.touch(FOLDER);
    await service.start(FOLDER, 'shop', COMMAND);

    service.touch(FOLDER);

    expect(statuses()).toEqual(['starting']);
  });

  it('should stop every preview when the server shuts down', async () => {
    await service.start(FOLDER, 'shop', COMMAND);
    await service.start('/workspaces/blog', 'blog', COMMAND);

    await service.onModuleDestroy();

    expect(processes.started.every(process => process.stopped)).toBe(true);
    expect(service.state(FOLDER, 'shop').status).toBe('stopped');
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

    await service.start(FOLDER, 'shop', COMMAND);
    leave();
    await service.stop(FOLDER, 'shop');

    expect(heard).toEqual(['starting']);
    expect(statuses()).toEqual(['starting', 'stopped']);
    expect(error).toHaveBeenCalledWith('preview_listener_failed: boom');
  });
});
