import { StubProjectFoldersChangeNotifierPort } from '../../workspace/testing/stub-project-folders-change-notifier.port.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';
import { WebProjectsService } from './web-projects.service.js';


describe('WebProjectsService', () => {
  let projectFolders: StubProjectFoldersChangeNotifierPort;
  let first: FakeClientConnection;
  let second: FakeClientConnection;
  let service: WebProjectsService;

  beforeEach(() => {
    const registry = new WebConnectionRegistryService();
    projectFolders = new StubProjectFoldersChangeNotifierPort();
    first = new FakeClientConnection('first');
    second = new FakeClientConnection('second');
    registry.register(first);
    registry.register(second);
    service = new WebProjectsService(registry, projectFolders);
    service.onModuleInit();
  });

  it('should broadcast the project folders to every connection whenever they change', () => {
    projectFolders.emit(['api', 'shop']);

    expect(first.sent).toEqual([{ type: 'projects.list', projects: ['api', 'shop'] }]);
    expect(second.sent).toEqual([{ type: 'projects.list', projects: ['api', 'shop'] }]);
  });

  it('should stop broadcasting on destroy', () => {
    service.onModuleDestroy();

    projectFolders.emit(['api']);

    expect(first.sent).toEqual([]);
  });
});
