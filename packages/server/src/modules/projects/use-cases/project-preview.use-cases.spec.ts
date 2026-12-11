import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import type { ProjectPreview } from '../models/project-preview.model.js';
import { previewService } from '../testing/project-preview.fixture.js';
import { StubProjectPreviewPort } from '../testing/stub-project-ports.js';
import { previewRevision } from '../utils/project-preview.util.js';

import { EditPreviewCommandsUseCase } from './edit-preview-commands.use-case.js';
import { ReadProjectPreviewUseCase } from './read-project-preview.use-case.js';


const PREVIEW: ProjectPreview = {
  setup: [{ name: 'install', command: 'pnpm install', directory: 'apps' }],
  services: [
    previewService({ name: 'api', command: 'api --port {port}', prepareCommand: 'pnpm migrate' }),
    previewService({ name: 'web', command: 'vite --port {port}', web: true, dependsOn: ['api'], buildCommand: 'pnpm build', outputDir: 'out' }),
  ],
};

const COMMANDS = {
  setup: [{ name: 'install', command: 'pnpm install --frozen-lockfile' }],
  services: [
    { name: 'api', command: 'pnpm lint && api --port {port}', prepareCommand: ' ', buildCommand: null },
    { name: 'web', command: 'vite --port {port}', prepareCommand: null, buildCommand: 'pnpm build' },
  ],
};

describe('the preview commands use cases', () => {
  let previews: StubProjectPreviewPort;
  let edit: EditPreviewCommandsUseCase;
  let read: ReadProjectPreviewUseCase;
  let changes: string[];

  beforeEach(async () => {
    const workspace = new StubWorkspacePort(['shop', 'notes']);
    previews = new StubProjectPreviewPort();
    await previews.save('shop', PREVIEW);
    changes = [];
    previews.onChange(project => changes.push(project));
    edit = new EditPreviewCommandsUseCase(workspace, previews);
    read = new ReadProjectPreviewUseCase(workspace, previews);
  });

  it('should read the recorded preview of a project with its revision, none for a project without one', async () => {
    await expect(read.execute('shop')).resolves.toEqual({ ok: true, preview: PREVIEW, revision: previewRevision(PREVIEW) });
    await expect(read.execute('notes')).resolves.toEqual({ ok: true, preview: null, revision: null });
    await expect(read.execute('missing')).resolves.toMatchObject({ ok: false, code: 'preview.unknownProject' });
  });

  it('should save the edited commands, keeping everything else, an empty preparation as none', async () => {
    const outcome = await edit.execute({ project: 'shop', revision: previewRevision(PREVIEW), commands: COMMANDS });

    const saved = await previews.get('shop');
    expect(saved).toEqual({
      setup: [{ name: 'install', command: 'pnpm install --frozen-lockfile', directory: 'apps' }],
      services: [
        { ...PREVIEW.services[0], command: 'pnpm lint && api --port {port}', prepareCommand: null },
        PREVIEW.services[1],
      ],
    });
    expect(outcome).toEqual({ outcome: 'saved', revision: previewRevision(saved!) });
    expect(changes).toEqual(['shop']);
  });

  it('should answer a conflict with what is recorded when the revision or the steps and services differ', async () => {
    const conflict = { outcome: 'conflict', preview: PREVIEW, revision: previewRevision(PREVIEW) };

    await expect(edit.execute({ project: 'shop', revision: 'old', commands: COMMANDS })).resolves.toEqual(conflict);
    await expect(edit.execute({ project: 'shop', revision: previewRevision(PREVIEW), commands: { ...COMMANDS, setup: [] } })).resolves.toEqual(conflict);
    await expect(edit.execute({ project: 'shop', revision: previewRevision(PREVIEW), commands: { ...COMMANDS, services: [...COMMANDS.services].reverse() } })).resolves.toEqual(conflict);
    expect(changes).toEqual([]);
  });

  it('should save nothing and answer every rule the commands break, with where it is', async () => {
    const outcome = await edit.execute({
      project: 'shop',
      revision: previewRevision(PREVIEW),
      commands: { ...COMMANDS, services: [COMMANDS.services[0], { ...COMMANDS.services[1], command: 'vite', buildCommand: 'build --port {port}' }] },
    });

    expect(outcome).toEqual({
      outcome: 'invalid',
      issues: [
        { path: ['services', 1, 'command'], reason: 'Service "web" shows a page, so its command must listen on {port}', code: 'projectPreview.webNeedsPort', params: { service: 'web' } },
        { path: ['services', 1, 'buildCommand'], reason: 'Service "web" builds without a port, so its build command takes no {port} or {port:<name>}', code: 'projectPreview.buildTakesNoPort', params: { service: 'web' } },
      ],
    });
    expect(await previews.get('shop')).toEqual(PREVIEW);
  });

  it('should refuse a project without a preview and an unknown one', async () => {
    await expect(edit.execute({ project: 'notes', revision: 'r', commands: COMMANDS })).resolves.toMatchObject({ ok: false, code: 'projectPreview.notRecorded', params: { project: 'notes' } });
    await expect(edit.execute({ project: 'missing', revision: 'r', commands: COMMANDS })).resolves.toMatchObject({ ok: false, code: 'preview.unknownProject' });
  });
});
