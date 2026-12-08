import { Logger } from '@nestjs/common';

import { StubProjectsChangeNotifierPort } from '../../projects/testing/stub-project-ports.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';
import { WebProjectsService } from './web-projects.service.js';


describe('WebProjectsService', () => {
  let workspace: StubWorkspacePort;
  let registry: WebConnectionRegistryService;
  let notifier: StubProjectsChangeNotifierPort;
  let requester: FakeClientConnection;
  let other: FakeClientConnection;
  let service: WebProjectsService;

  beforeEach(() => {
    workspace = new StubWorkspacePort(['api']);
    registry = new WebConnectionRegistryService();
    notifier = new StubProjectsChangeNotifierPort();
    requester = new FakeClientConnection('requester');
    other = new FakeClientConnection('other');
    registry.register(requester);
    registry.register(other);
    service = new WebProjectsService(workspace, registry, notifier);
    service.onModuleInit();
  });

  afterEach(() => {
    service.onModuleDestroy();
    rs.restoreAllMocks();
  });

  it('should broadcast the project list when a project changes', async () => {
    workspace.folders = ['api', 'shop'];
    notifier.notify();

    await rs.waitFor(() => expect(other.sent).toEqual([{ type: 'projects.list', projects: ['api', 'shop'] }]));
    expect(requester.sent).toEqual([{ type: 'projects.list', projects: ['api', 'shop'] }]);
  });

  it('should log and go on when listing projects fails, and stop listening on destroy', async () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const listProjects = rs.spyOn(workspace, 'listProjectFolders').mockRejectedValueOnce(new Error('EACCES')).mockRejectedValueOnce('denied');

    notifier.notify();
    await notifier.flush();
    expect(error).toHaveBeenCalledWith('projects_broadcast_failed: EACCES');

    notifier.notify();
    await notifier.flush();
    expect(error).toHaveBeenCalledWith('projects_broadcast_failed: denied');

    service.onModuleDestroy();
    notifier.notify();
    await notifier.flush();
    expect(listProjects).toHaveBeenCalledTimes(2);
    expect(other.sent).toEqual([]);
  });
});
