import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { StubProjectPreviewPort } from '../../projects/testing/stub-project-ports.js';
import { EditPreviewCommandsUseCase } from '../../projects/use-cases/edit-preview-commands.use-case.js';
import { ReadProjectPreviewUseCase } from '../../projects/use-cases/read-project-preview.use-case.js';
import { previewRevision } from '../../projects/utils/project-preview-write.util.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebProjectPreviewService } from './web-project-preview.service.js';


const PREVIEW: ProjectPreview = {
  setup: [{ name: 'install', command: 'pnpm install', directory: null }],
  services: [previewService({ name: 'web', command: 'vite --port {port}', web: true, buildCommand: 'pnpm build' })],
};
const COMMANDS = {
  setup: [{ name: 'install', command: 'pnpm install' }],
  services: [{ name: 'web', command: 'vite --port {port}', cleanupCommand: null, prepareCommand: null, buildCommand: 'pnpm build' }],
};

describe('WebProjectPreviewService', () => {
  let connection: FakeClientConnection;
  let service: WebProjectPreviewService;

  beforeEach(async () => {
    const workspace = new StubWorkspacePort(['shop']);
    const previews = new StubProjectPreviewPort();
    await previews.save('shop', PREVIEW);
    service = new WebProjectPreviewService(new ReadProjectPreviewUseCase(workspace, previews), new EditPreviewCommandsUseCase(workspace, previews));
    connection = new FakeClientConnection();
  });

  it('should answer the commands of the recorded preview, each service saying whether it shows a page', async () => {
    await service.handle(connection, { type: 'project.preview.get', requestId: 'r1', project: 'shop' });
    await service.handle(connection, { type: 'project.preview.get', requestId: 'r2', project: 'missing' });

    expect(connection.sent).toEqual([
      { type: 'project.preview', requestId: 'r1', project: 'shop', commands: { setup: COMMANDS.setup, services: [{ ...COMMANDS.services[0], web: true }] }, revision: previewRevision(PREVIEW) },
      { type: 'project.preview.result', requestId: 'r2', project: 'missing', result: { outcome: 'refused', reason: 'Unknown project "missing"', code: 'preview.unknownProject', params: { project: 'missing' } } },
    ]);
  });

  it('should answer a save with the new revision, the broken rules, what is recorded now or why it was refused', async () => {
    const save = (requestId: string, revision: string, commands = COMMANDS) => service.handle(connection, { type: 'project.preview.save', requestId, project: 'shop', revision, commands });

    await save('r1', 'old');
    await save('r2', previewRevision(PREVIEW), { ...COMMANDS, services: [{ ...COMMANDS.services[0], command: 'vite' }] });
    await save('r3', previewRevision(PREVIEW), { ...COMMANDS, setup: [{ name: 'install', command: 'npm ci' }] });
    await service.handle(connection, { type: 'project.preview.save', requestId: 'r4', project: 'missing', revision: 'r', commands: COMMANDS });

    expect(connection.sent.map(event => event.type === 'project.preview.result' && event.result)).toEqual([
      { outcome: 'conflict', commands: { setup: COMMANDS.setup, services: [{ ...COMMANDS.services[0], web: true }] }, revision: previewRevision(PREVIEW) },
      { outcome: 'invalid', issues: [{ path: ['services', 0, 'command'], reason: 'Service "web" shows a page, so its command must listen on {port}', code: 'projectPreview.webNeedsPort', params: { service: 'web' } }] },
      { outcome: 'saved', revision: expect.stringMatching(/^[0-9a-f]{16}$/) },
      { outcome: 'refused', reason: 'Unknown project "missing"', code: 'preview.unknownProject', params: { project: 'missing' } },
    ]);
  });
});
