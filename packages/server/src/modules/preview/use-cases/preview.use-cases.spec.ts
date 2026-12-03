import { StubProjectSettingsPort } from '../../projects/testing/stub-project-ports.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import { PreviewSessionsService } from '../services/preview-sessions.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';
import { StubPreviewNetworkPort, StubPreviewProcessPort } from '../testing/stub-preview-ports.js';

import { GetPreviewUseCase } from './get-preview.use-case.js';
import { StartPreviewUseCase } from './start-preview.use-case.js';
import { StopPreviewUseCase } from './stop-preview.use-case.js';


const DEV_COMMAND = 'pnpm dev -- --port {port}';

describe('the preview use cases', () => {
  let processes: StubPreviewProcessPort;
  let projectSettings: StubProjectSettingsPort;
  let sessions: PreviewSessionsService;
  let start: StartPreviewUseCase;
  let get: GetPreviewUseCase;
  let stop: StopPreviewUseCase;

  beforeEach(() => {
    processes = new StubPreviewProcessPort();
    projectSettings = new StubProjectSettingsPort();
    sessions = new PreviewSessionsService(processes, new StubPreviewNetworkPort(), new StubRuntimeSettings());
    const targets = new PreviewTargetService(new StubWorkspacePort(['shop', 'notes']), projectSettings);
    start = new StartPreviewUseCase(targets, sessions);
    get = new GetPreviewUseCase(targets, sessions);
    stop = new StopPreviewUseCase(targets, sessions);
  });

  describe('StartPreviewUseCase', () => {
    it('should start the dev command the project has, in its folder', async () => {
      await projectSettings.save('shop', { devCommand: DEV_COMMAND });

      const outcome = await start.execute({ project: 'shop' });

      expect(outcome).toEqual({ ok: true, view: { folder: '/workspaces/shop', project: 'shop', status: 'starting', devCommand: DEV_COMMAND } });
      expect(processes.started[0].options).toMatchObject({ directory: '/workspaces/shop', command: 'pnpm dev -- --port 5200' });
    });

    it('should keep a dev command the user gives and run it', async () => {
      const outcome = await start.execute({ project: 'notes', command: 'npm run dev -- --port {port}' });

      expect(outcome).toMatchObject({ ok: true, view: { devCommand: 'npm run dev -- --port {port}' } });
      expect(await projectSettings.get('notes')).toEqual({ setupCommand: null, devCommand: 'npm run dev -- --port {port}', buildCommand: null, outputDir: null });
      expect(processes.started[0].options.command).toBe('npm run dev -- --port 5200');
    });

    it('should start in the folder it is given, such as a task folder of the project', async () => {
      await projectSettings.save('shop', { devCommand: DEV_COMMAND });

      await start.execute({ project: 'shop', folder: '/workspaces/.worktrees/web-1/T-3' });

      expect(processes.started[0].options.directory).toBe('/workspaces/.worktrees/web-1/T-3');
    });

    it('should refuse a project with no dev command, whatever package manager its files suggest', async () => {
      const outcome = await start.execute({ project: 'notes' });

      expect(outcome).toEqual({ ok: false, error: expect.stringContaining('no dev command') });
      expect(processes.started).toHaveLength(0);
    });

    it('should refuse an unknown project', async () => {
      await expect(start.execute({ project: 'missing' })).resolves.toEqual({ ok: false, error: 'Unknown project "missing"' });
    });
  });

  describe('GetPreviewUseCase', () => {
    it('should describe a project with no preview as stopped, with its dev command', async () => {
      await projectSettings.save('shop', { devCommand: DEV_COMMAND });

      await expect(get.execute({ project: 'shop' })).resolves.toEqual({
        ok: true,
        view: { folder: '/workspaces/shop', project: 'shop', status: 'stopped', devCommand: DEV_COMMAND },
      });
    });

    it('should describe a preview that is starting', async () => {
      await start.execute({ project: 'notes', command: DEV_COMMAND });

      await expect(get.execute({ project: 'notes' })).resolves.toMatchObject({ ok: true, view: { status: 'starting' } });
    });

    it('should refuse an unknown project', async () => {
      await expect(get.execute({ project: 'missing' })).resolves.toEqual({ ok: false, error: 'Unknown project "missing"' });
    });
  });

  describe('StopPreviewUseCase', () => {
    it('should stop the preview of a project', async () => {
      await start.execute({ project: 'notes', command: DEV_COMMAND });

      const outcome = await stop.execute({ project: 'notes' });

      expect(outcome).toMatchObject({ ok: true, view: { status: 'stopped', devCommand: DEV_COMMAND } });
      expect(processes.started[0].stopped).toBe(true);
    });

    it('should refuse an unknown project', async () => {
      await expect(stop.execute({ project: 'missing' })).resolves.toEqual({ ok: false, error: 'Unknown project "missing"' });
    });
  });
});
