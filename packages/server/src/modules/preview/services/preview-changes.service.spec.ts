import { Logger } from '@nestjs/common';

import { SINGLE_WEB_PREVIEW } from '../../projects/testing/project-preview.fixture.js';
import { createPreviewKit } from '../testing/create-preview-kit.js';

import { PreviewChangesService } from './preview-changes.service.js';


describe('PreviewChangesService', () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should stop the previews of a project as changed when its preview is recorded again, until destroyed', async () => {
    const kit = createPreviewKit();
    const service = new PreviewChangesService(kit.projectPreviews, kit.runs);
    service.onModuleInit();
    await kit.projectPreviews.save('shop', SINGLE_WEB_PREVIEW);
    await kit.start.execute({ project: 'shop', action: 'open' });
    const stopProject = rs.spyOn(kit.runs, 'stopProject');

    await kit.projectPreviews.save('shop', SINGLE_WEB_PREVIEW);
    service.onModuleDestroy();
    await kit.projectPreviews.save('shop', SINGLE_WEB_PREVIEW);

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

    await kit.projectPreviews.save('shop', SINGLE_WEB_PREVIEW);

    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_stop_failed: shop: kill failed'));
  });

  it('should be destroyed before it started without failing', () => {
    const kit = createPreviewKit();

    expect(() => new PreviewChangesService(kit.projectPreviews, kit.runs).onModuleDestroy()).not.toThrow();
  });
});
