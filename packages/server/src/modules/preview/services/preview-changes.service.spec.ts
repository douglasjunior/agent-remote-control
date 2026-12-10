import { Logger } from '@nestjs/common';

import { createPreviewKit } from '../testing/create-preview-kit.js';

import { PreviewChangesService } from './preview-changes.service.js';


const PREVIEW = {
  setup: [],
  services: [{ name: 'web', command: 'vite --port {port}', directory: null, web: true, dependsOn: [], readyPort: null, buildCommand: null, outputDir: null }],
};

describe('PreviewChangesService', () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should stop the previews of a project as changed when its preview is recorded again, until destroyed', async () => {
    const kit = createPreviewKit();
    const service = new PreviewChangesService(kit.projectPreviews, kit.runs);
    service.onModuleInit();
    await kit.projectPreviews.save('shop', PREVIEW);
    await kit.start.execute({ project: 'shop', action: 'open' });
    const stopProject = rs.spyOn(kit.runs, 'stopProject');

    await kit.projectPreviews.save('shop', PREVIEW);
    service.onModuleDestroy();
    await kit.projectPreviews.save('shop', PREVIEW);

    expect(stopProject).toHaveBeenCalledTimes(1);
    expect(stopProject).toHaveBeenCalledWith('shop');
    expect(kit.runs.state('/workspaces/shop', 'shop', 'dev').run).toEqual({ status: 'stopped', reason: 'not-started' });
  });

  it('should log a stop that failed', async () => {
    const kit = createPreviewKit();
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    rs.spyOn(kit.runs, 'stopProject').mockRejectedValue(new Error('kill failed'));
    const service = new PreviewChangesService(kit.projectPreviews, kit.runs);
    service.onModuleInit();

    await kit.projectPreviews.save('shop', PREVIEW);

    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_stop_failed: shop: kill failed'));
  });

  it('should be destroyed before it started without failing', () => {
    const kit = createPreviewKit();

    expect(() => new PreviewChangesService(kit.projectPreviews, kit.runs).onModuleDestroy()).not.toThrow();
  });
});
