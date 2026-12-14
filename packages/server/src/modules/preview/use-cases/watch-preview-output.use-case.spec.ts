import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';
import type { PreviewOutputChange } from '../models/preview-output.model.js';
import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';


const PREVIEW: ProjectPreview = {
  setup: [{ name: 'install', command: 'pnpm install', directory: null }],
  services: [
    previewService({ name: 'api', command: 'api --port {port}', cleanupCommand: 'docker rm -f shop-api', prepareCommand: 'pnpm migrate' }),
    previewService({ name: 'store', command: 'store --port {port}', web: true, dependsOn: ['api'], buildCommand: 'pnpm build' }),
  ],
};

describe('WatchPreviewOutputUseCase', () => {
  let kit: ReturnType<typeof createPreviewKit>;

  beforeEach(async () => {
    kit = createPreviewKit();
    await kit.projectPreviews.save('shop', PREVIEW);
  });

  it('should read a source the project has in the mode, of the project or of a task folder', async () => {
    const heard: PreviewOutputChange[] = [];
    const sources = [
      { mode: 'dev', source: { kind: 'setup', step: 'install' } },
      { mode: 'dev', source: { kind: 'service', service: 'api', phase: 'cleanup' } },
      { mode: 'dev', source: { kind: 'service', service: 'api', phase: 'prepare' } },
      { mode: 'dev', source: { kind: 'service', service: 'store', phase: 'start' } },
      { mode: 'bundled', source: { kind: 'service', service: 'store', phase: 'build' } },
    ] as const;

    for (const { mode, source } of sources) {
      const outcome = await kit.watchOutput.execute({ project: 'shop', mode, source }, change => heard.push(change));
      expect(outcome).toEqual({ ok: true, unwatch: expect.any(Function) });
    }
    const task = await kit.watchOutput.execute({ project: 'shop', task: { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' }, mode: 'dev', source: sources[0].source }, () => undefined);

    expect(task.ok).toBe(true);
    expect(heard).toEqual(sources.map(() => ({ kind: 'reset', lines: [], cut: false })));
  });

  it('should refuse a source the project does not have in the mode, a project without a preview and an unknown one', async () => {
    const refused = [
      { mode: 'dev', source: { kind: 'setup', step: 'generate' } },
      { mode: 'dev', source: { kind: 'service', service: 'store', phase: 'cleanup' } },
      { mode: 'dev', source: { kind: 'service', service: 'store', phase: 'prepare' } },
      { mode: 'dev', source: { kind: 'service', service: 'store', phase: 'build' } },
      { mode: 'dev', source: { kind: 'service', service: 'queue', phase: 'start' } },
      { mode: 'bundled', source: { kind: 'service', service: 'api', phase: 'build' } },
      { mode: 'bundled', source: { kind: 'service', service: 'store', phase: 'start' } },
    ] as const;

    for (const { mode, source } of refused) {
      await expect(kit.watchOutput.execute({ project: 'shop', mode, source }, () => undefined)).resolves.toMatchObject({ ok: false, code: 'preview.unknownOutput' });
    }
    await expect(kit.watchOutput.execute({ project: 'notes', mode: 'dev', source: refused[0].source }, () => undefined)).resolves.toMatchObject({
      ok: false,
      error: 'This preview has no output named "setup:generate"',
    });
    await expect(kit.watchOutput.execute({ project: 'missing', mode: 'dev', source: refused[0].source }, () => undefined)).resolves.toMatchObject({ ok: false, code: 'preview.unknownProject' });
  });
});
