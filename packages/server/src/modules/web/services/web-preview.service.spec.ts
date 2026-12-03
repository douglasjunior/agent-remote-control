import { Logger } from '@nestjs/common';

import { PreviewSessionsService } from '../../preview/services/preview-sessions.service.js';
import { PreviewTargetService } from '../../preview/services/preview-target.service.js';
import { StubPreviewNetworkPort, StubPreviewProcessPort } from '../../preview/testing/stub-preview-ports.js';
import { GetPreviewUseCase } from '../../preview/use-cases/get-preview.use-case.js';
import { StartPreviewUseCase } from '../../preview/use-cases/start-preview.use-case.js';
import { StopPreviewUseCase } from '../../preview/use-cases/stop-preview.use-case.js';
import { StubProjectSettingsPort } from '../../projects/testing/stub-project-ports.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';
import { WebPreviewService } from './web-preview.service.js';


const DEV_COMMAND = 'pnpm dev -- --port {port}';

describe('WebPreviewService', () => {
  let processes: StubPreviewProcessPort;
  let network: StubPreviewNetworkPort;
  let requester: FakeClientConnection;
  let other: FakeClientConnection;
  let projectSettings: StubProjectSettingsPort;
  let service: WebPreviewService;

  beforeEach(async () => {
    processes = new StubPreviewProcessPort();
    network = new StubPreviewNetworkPort();
    const registry = new WebConnectionRegistryService();
    requester = new FakeClientConnection('requester');
    other = new FakeClientConnection('other');
    registry.register(requester);
    registry.register(other);
    projectSettings = new StubProjectSettingsPort();
    await projectSettings.save('shop', { devCommand: DEV_COMMAND });
    const sessions = new PreviewSessionsService(processes, network, new StubRuntimeSettings());
    const targets = new PreviewTargetService(new StubWorkspacePort(['shop']), projectSettings);
    service = new WebPreviewService(
      new GetPreviewUseCase(targets, sessions),
      new StartPreviewUseCase(targets, sessions),
      new StopPreviewUseCase(targets, sessions),
      sessions,
      projectSettings,
      registry,
    );
    service.onModuleInit();
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it('should answer a get with the state of the project', async () => {
    await service.handle(requester, { type: 'preview.get', project: 'shop' });

    expect(requester.sent).toEqual([{ type: 'preview.state', project: 'shop', status: 'stopped', devCommand: DEV_COMMAND }]);
    expect(other.sent).toEqual([]);
  });

  it('should tell every connection when a preview starts', async () => {
    await service.handle(requester, { type: 'preview.start', project: 'shop' });
    await rs.waitFor(() => expect(other.sent).toHaveLength(1));

    expect(other.sent).toEqual([{ type: 'preview.state', project: 'shop', status: 'starting', devCommand: DEV_COMMAND }]);
    expect(requester.sent).toContainEqual({ type: 'preview.state', project: 'shop', status: 'starting', devCommand: DEV_COMMAND });
  });

  it('should tell every connection what failed, with the output', async () => {
    await service.handle(requester, { type: 'preview.start', project: 'shop' });
    processes.started[0].print('boom');
    processes.started[0].exit(2);
    await rs.waitFor(() => expect(other.sent).toHaveLength(2));

    expect(other.sent[1]).toEqual({
      type: 'preview.state',
      project: 'shop',
      status: 'failed',
      error: 'The dev server stopped with exit code 2 before the preview was ready',
      logs: ['boom'],
      devCommand: DEV_COMMAND,
    });
  });

  it('should tell every connection the URL once the dev server answers, and when it is stopped', async () => {
    network.listening.add(5200);
    await service.handle(requester, { type: 'preview.start', project: 'shop' });
    await rs.waitFor(() => expect(other.sent.map(event => event.type === 'preview.state' && event.status)).toEqual(['starting', 'running']));

    await service.handle(requester, { type: 'preview.stop', project: 'shop' });
    await rs.waitFor(() => expect(other.sent).toHaveLength(3));

    expect(other.sent[1]).toMatchObject({ status: 'running', url: 'http://127.0.0.1:5200' });
    expect(other.sent[2]).toMatchObject({ status: 'stopped' });
  });

  it('should refuse a command for an unknown project, to the requester only', async () => {
    await service.handle(requester, { type: 'preview.start', project: 'missing' });

    expect(requester.sent).toEqual([{ type: 'preview.refused', project: 'missing', reason: 'Unknown project "missing"' }]);
    expect(other.sent).toEqual([]);
  });

  it('should log a change it cannot describe and go on', async () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await service.handle(requester, { type: 'preview.start', project: 'shop' });
    await rs.waitFor(() => expect(other.sent).toHaveLength(1));
    const get = rs.spyOn(projectSettings, 'get').mockRejectedValueOnce(new Error('database is locked'));

    processes.started[0].exit(1);
    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_broadcast_failed: database is locked'));
    await service.handle(requester, { type: 'preview.start', project: 'shop' });
    get.mockRejectedValueOnce('locked');
    processes.started[1].exit(1);
    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_broadcast_failed: locked'));

    expect(other.sent.filter(event => event.type === 'preview.state' && event.status === 'failed')).toEqual([]);
  });
});
