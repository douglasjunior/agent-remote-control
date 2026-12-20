import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';


const PREVIEW: ProjectPreview = {
  setup: [],
  services: [
    previewService({ name: 'api', command: 'api --port {port}' }),
    previewService({ name: 'store', command: 'store --port {port}', web: true }),
    previewService({ name: 'admin', command: 'admin --port {port}', web: true }),
  ],
};

describe('ChoosePreviewUseCase', () => {
  let kit: ReturnType<typeof createPreviewKit>;

  beforeEach(async () => {
    kit = createPreviewKit();
    await kit.projectPreviews.save('shop', PREVIEW);
  });

  it('should keep the web service the person picked for the project of the conversation', async () => {
    const outcome = await kit.choose.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'admin' });

    expect(outcome).toEqual({ ok: true });
    await expect(kit.choices.all(PREVIEW_CONVERSATION)).resolves.toEqual({ shop: 'admin' });
  });

  it('should refuse a project the workspace does not have', async () => {
    const outcome = await kit.choose.execute({ conversationId: PREVIEW_CONVERSATION, project: 'missing', service: 'admin' });

    expect(outcome).toMatchObject({ ok: false, code: 'preview.unknownProject' });
    await expect(kit.choices.all(PREVIEW_CONVERSATION)).resolves.toEqual({});
  });

  it('should refuse a service that is not a web service of the project, and a project that records no preview', async () => {
    const notWeb = await kit.choose.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'api' });
    const unknown = await kit.choose.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'nope' });
    const unrecorded = await kit.choose.execute({ conversationId: PREVIEW_CONVERSATION, project: 'notes', service: 'store' });

    expect(notWeb).toMatchObject({ ok: false, code: 'preview.unknownService', params: { project: 'shop', service: 'api' } });
    expect(unknown).toMatchObject({ ok: false, code: 'preview.unknownService' });
    expect(unrecorded).toMatchObject({ ok: false, code: 'preview.unknownService' });
    await expect(kit.choices.all(PREVIEW_CONVERSATION)).resolves.toEqual({});
  });
});
