import { StubProjectRepositoryPort, StubProjectSettingsPort, StubProjectSetupPort, StubProjectTemplatesPort } from '../../projects/testing/stub-project-ports.js';
import { CreateProjectFromTemplateUseCase } from '../../projects/use-cases/create-project-from-template.use-case.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';
import { WebProjectsService } from './web-projects.service.js';


describe('WebProjectsService', () => {
  let workspace: StubWorkspacePort;
  let registry: WebConnectionRegistryService;
  let requester: FakeClientConnection;
  let other: FakeClientConnection;
  let service: WebProjectsService;

  beforeEach(() => {
    workspace = new StubWorkspacePort(['api']);
    registry = new WebConnectionRegistryService();
    requester = new FakeClientConnection('requester');
    other = new FakeClientConnection('other');
    registry.register(requester);
    registry.register(other);
    const createProject = new CreateProjectFromTemplateUseCase(
      workspace,
      new StubProjectTemplatesPort(),
      new StubProjectRepositoryPort(),
      new StubProjectSettingsPort(),
      new StubProjectSetupPort(),
    );
    service = new WebProjectsService(createProject, workspace, registry);
  });

  it('should answer the requester and tell every connection the projects after one is created', async () => {
    await service.create(requester, { type: 'project.create', requestId: 'r1', template: 'web-app', name: 'Shop' });

    expect(requester.sent).toContainEqual({ type: 'project.result', requestId: 'r1', ok: true, project: 'shop' });
    expect(other.sent).toEqual([{ type: 'projects.list', projects: ['api'] }]);
  });

  it('should answer only the requester when the project is refused', async () => {
    await service.create(requester, { type: 'project.create', requestId: 'r2', template: 'web-app', name: 'api' });

    expect(requester.sent).toEqual([{ type: 'project.result', requestId: 'r2', ok: false, error: 'A project named "api" already exists' }]);
    expect(other.sent).toEqual([]);
  });
});
