import { MAX_VARIABLES_SAVE_BYTES, saveCommandBytes, type ServiceVariables } from '@agent-remote-control/protocol/project-variables';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { Logger } from '@nestjs/common';

import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { StubProjectPreviewPort, StubProjectVariablesPort } from '../../projects/testing/stub-project-ports.js';
import { ListVariableKeysUseCase, type VariableKeysList } from '../../projects/use-cases/list-variable-keys.use-case.js';
import { ReadProjectVariablesUseCase } from '../../projects/use-cases/read-project-variables.use-case.js';
import { SaveProjectVariablesUseCase } from '../../projects/use-cases/save-project-variables.use-case.js';
import { variablesRevision } from '../../projects/utils/project-variables.util.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';
import { WebProjectVariablesService } from './web-project-variables.service.js';


const PREVIEW: ProjectPreview = {
  setup: [],
  services: [
    previewService({ name: 'api', command: 'api --port {port}' }),
    previewService({ name: 'admin', command: 'vite --port {port}', web: true }),
  ],
};

const SECRET = 's3cret-value';
const variables = (service: string, ...pairs: [string, string][]): ServiceVariables => ({ service, variables: pairs.map(([key, value]) => ({ key, value })) });
const EMPTY = [variables('api'), variables('admin')];

class FailingListVariableKeysUseCase extends ListVariableKeysUseCase {
  override async execute(): Promise<VariableKeysList> {
    throw new Error('database is locked');
  }
}

describe('WebProjectVariablesService', () => {
  let connection: FakeClientConnection;
  let other: FakeClientConnection;
  let previews: StubProjectPreviewPort;
  let port: StubProjectVariablesPort;
  let workspace: StubWorkspacePort;
  let service: WebProjectVariablesService;

  const create = (keys = new ListVariableKeysUseCase(workspace, port)): WebProjectVariablesService => {
    const registry = new WebConnectionRegistryService();
    registry.register(connection);
    registry.register(other);
    return new WebProjectVariablesService(new ReadProjectVariablesUseCase(workspace, port), new SaveProjectVariablesUseCase(workspace, port), keys, port, previews, registry);
  };
  const save = (requestId: string, services: readonly ServiceVariables[], revision = variablesRevision(current()), project = 'shop') =>
    service.handle(connection, { type: 'project.variables.save', requestId, project, revision, services: [...services] });
  const current = (): ServiceVariables[] => PREVIEW.services.map(({ name }) => variables(name, ...port.rows('shop').filter(row => row.service === name).map(({ key, value }): [string, string] => [key, value])));
  const changedEvents = (target: FakeClientConnection): ServerEvent[] => target.sent.filter(event => event.type === 'project.variables.changed');

  beforeEach(async () => {
    workspace = new StubWorkspacePort(['shop', 'notes']);
    previews = new StubProjectPreviewPort();
    await previews.save('shop', PREVIEW);
    port = new StubProjectVariablesPort(previews);
    connection = new FakeClientConnection('connection-1');
    other = new FakeClientConnection('connection-2');
    service = create();
    service.onModuleInit();
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it('should answer the services and the revision, and why a get is refused', async () => {
    await save('r0', [variables('api', ['API_SECRET', SECRET]), variables('admin')]);
    connection.sent.length = 0;

    await service.handle(connection, { type: 'project.variables.get', requestId: 'r1', project: 'shop' });
    await service.handle(connection, { type: 'project.variables.get', requestId: 'r2', project: 'notes' });
    await service.handle(connection, { type: 'project.variables.get', requestId: 'r3', project: 'missing' });

    expect(connection.sent).toEqual([
      { type: 'project.variables', requestId: 'r1', project: 'shop', services: [variables('api', ['API_SECRET', SECRET]), variables('admin')], revision: variablesRevision(current()) },
      { type: 'project.variables.result', requestId: 'r2', project: 'notes', result: { outcome: 'refused', reason: 'Project "notes" has no recorded preview', code: 'projectVariables.noRecordedPreview', params: { project: 'notes' } } },
      { type: 'project.variables.result', requestId: 'r3', project: 'missing', result: { outcome: 'refused', reason: 'Unknown project "missing"', code: 'preview.unknownProject', params: { project: 'missing' } } },
    ]);
  });

  it('should answer the keys with whether each has a value and never a value, and why the keys are refused', async () => {
    await save('r0', [variables('api', ['API_SECRET', SECRET], ['TOKEN', '']), variables('admin')]);
    connection.sent.length = 0;

    await service.handle(connection, { type: 'project.variables.keys', requestId: 'r1', project: 'shop' });
    await service.handle(connection, { type: 'project.variables.keys', requestId: 'r2', project: 'notes' });

    expect(connection.sent).toEqual([
      {
        type: 'project.variables.keyList',
        requestId: 'r1',
        project: 'shop',
        services: [{ service: 'api', keys: [{ key: 'API_SECRET', hasValue: true }, { key: 'TOKEN', hasValue: false }] }, { service: 'admin', keys: [] }],
        missing: true,
      },
      { type: 'project.variables.result', requestId: 'r2', project: 'notes', result: { outcome: 'refused', reason: 'Project "notes" has no recorded preview', code: 'projectVariables.noRecordedPreview', params: { project: 'notes' } } },
    ]);
    expect(JSON.stringify(connection.sent)).not.toContain(SECRET);
  });

  it('should answer each outcome of a save to the requester alone', async () => {
    const stale = variablesRevision(EMPTY);
    await save('r1', [variables('api', ['K1', 'a']), variables('admin')]);
    await save('r2', [variables('api', ['K1', 'b']), variables('admin')], stale);
    await save('r3', [variables('api', ['1BAD', 'b']), variables('admin')]);
    await save('r4', EMPTY, 'x', 'notes');

    expect(connection.sent.filter(event => event.type === 'project.variables.result')).toEqual([
      { type: 'project.variables.result', requestId: 'r1', project: 'shop', result: { outcome: 'saved', revision: variablesRevision([variables('api', ['K1', 'a']), variables('admin')]) } },
      { type: 'project.variables.result', requestId: 'r2', project: 'shop', result: { outcome: 'conflict', services: [variables('api', ['K1', 'a']), variables('admin')], revision: variablesRevision([variables('api', ['K1', 'a']), variables('admin')]) } },
      { type: 'project.variables.result', requestId: 'r3', project: 'shop', result: { outcome: 'invalid', issues: [expect.objectContaining({ path: ['services', 0, 'variables', 0, 'key'], code: 'projectVariables.invalidKey' })] } },
      { type: 'project.variables.result', requestId: 'r4', project: 'notes', result: { outcome: 'refused', reason: 'Project "notes" has no recorded preview', code: 'projectVariables.noRecordedPreview', params: { project: 'notes' } } },
    ]);
    expect(other.sent.filter(event => event.type === 'project.variables.result')).toEqual([]);
  });

  it('should refuse a save whose command is over the limit with the save-too-large issue', async () => {
    const services = [variables('api', ['BIG', 'x'.repeat(16 * 1024)], ...Array.from({ length: 11 }, (_, index): [string, string] => [`K${index}`, 'y'.repeat(16 * 1024)])), variables('admin')];
    const command = { type: 'project.variables.save' as const, requestId: 'r1', project: 'shop', revision: variablesRevision(EMPTY), services };
    expect(saveCommandBytes(command)).toBeGreaterThan(MAX_VARIABLES_SAVE_BYTES);

    await service.handle(connection, command);

    expect(connection.sent).toEqual([{ type: 'project.variables.result', requestId: 'r1', project: 'shop', result: { outcome: 'invalid', issues: [expect.objectContaining({ path: [], code: 'projectVariables.saveTooLarge' })] } }]);
    expect(port.rows('shop')).toEqual([]);
  });

  it('should broadcast a change without values to every connection and nothing for a save that changes nothing', async () => {
    await save('r1', [variables('api', ['API_SECRET', SECRET]), variables('admin')]);
    await save('r2', [variables('api', ['API_SECRET', SECRET]), variables('admin')]);
    await save('r3', [variables('api', ['API_SECRET', `${SECRET}-2`]), variables('admin')]);

    await rs.waitFor(() => expect(changedEvents(other)).toHaveLength(2));
    for (const target of [connection, other]) {
      expect(changedEvents(target)).toEqual([
        { type: 'project.variables.changed', project: 'shop', missing: false },
        { type: 'project.variables.changed', project: 'shop', missing: false },
      ]);
    }
    expect(JSON.stringify(other.sent)).not.toContain(SECRET);
  });

  it('should broadcast that a value is missing while a key has none and that none is missing once it is filled', async () => {
    await save('r1', [variables('api', ['TOKEN', '']), variables('admin')]);
    await rs.waitFor(() => expect(changedEvents(other)).toHaveLength(1));
    await save('r2', [variables('api', ['TOKEN', SECRET]), variables('admin')]);
    await rs.waitFor(() => expect(changedEvents(other)).toHaveLength(2));

    expect(changedEvents(other)).toEqual([
      { type: 'project.variables.changed', project: 'shop', missing: true },
      { type: 'project.variables.changed', project: 'shop', missing: false },
    ]);
    expect(JSON.stringify(other.sent)).not.toContain(SECRET);
  });

  it('should broadcast again when a recorded preview drops the only service with an empty key and when it brings the service back', async () => {
    await save('r1', [variables('api', ['TOKEN', '']), variables('admin')]);
    await rs.waitFor(() => expect(changedEvents(other)).toHaveLength(1));

    await previews.save('shop', { setup: [], services: [PREVIEW.services[1]] });
    await rs.waitFor(() => expect(changedEvents(other)).toHaveLength(2));
    await previews.save('shop', PREVIEW);
    await rs.waitFor(() => expect(changedEvents(other)).toHaveLength(3));

    expect(changedEvents(other)).toEqual([
      { type: 'project.variables.changed', project: 'shop', missing: true },
      { type: 'project.variables.changed', project: 'shop', missing: false },
      { type: 'project.variables.changed', project: 'shop', missing: true },
    ]);
  });

  it('should stop broadcasting once destroyed', async () => {
    service.onModuleDestroy();
    await previews.save('shop', { setup: [], services: [PREVIEW.services[1]] });
    await previews.save('shop', PREVIEW);

    await save('r1', [variables('api', ['TOKEN', '']), variables('admin')]);
    const probe = create();
    probe.onModuleInit();
    await save('r2', [variables('api', ['TOKEN', SECRET]), variables('admin')]);

    await rs.waitFor(() => expect(changedEvents(other)).toHaveLength(1));
    probe.onModuleDestroy();
    expect(changedEvents(other)).toEqual([{ type: 'project.variables.changed', project: 'shop', missing: false }]);
  });

  it('should broadcast that nothing is missing for a project whose keys cannot be listed', async () => {
    await port.update('notes', () => ({ change: { services: ['api'], rows: [{ service: 'api', key: 'TOKEN', value: '' }] }, result: null }));

    await rs.waitFor(() => expect(changedEvents(other)).toEqual([{ type: 'project.variables.changed', project: 'notes', missing: false }]));
  });

  it('should warn and keep running when the change cannot be listed', async () => {
    service.onModuleDestroy();
    service = create(new FailingListVariableKeysUseCase(workspace, port));
    service.onModuleInit();
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    await save('r1', [variables('api', ['TOKEN', '']), variables('admin')]);
    await rs.waitFor(() => expect(warn).toHaveBeenCalledWith('Could not tell the connections that the variables of "shop" changed: database is locked'));

    expect(changedEvents(other)).toEqual([]);
  });
});
