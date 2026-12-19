import { Logger } from '@nestjs/common';

import { SINGLE_WEB_PREVIEW } from '../../projects/testing/project-preview.fixture.js';
import { createPreviewKit } from '../testing/create-preview-kit.js';

import { PreviewVariablesChangesService } from './preview-variables-changes.service.js';


describe('PreviewVariablesChangesService', () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  async function saveVariable(kit: ReturnType<typeof createPreviewKit>, value: string): Promise<void> {
    await kit.variablesPort.update('shop', () => ({ change: { services: ['web'], rows: [{ service: 'web', key: 'K', value }] }, result: undefined }));
  }

  it('should apply the variables of a project when they change, until destroyed', async () => {
    const kit = createPreviewKit();
    const service = new PreviewVariablesChangesService(kit.variablesPort, kit.runs);
    service.onModuleInit();
    const applyVariables = rs.spyOn(kit.runs, 'applyVariables');

    await saveVariable(kit, 'one');
    service.onModuleDestroy();
    await saveVariable(kit, 'two');

    expect(applyVariables).toHaveBeenCalledTimes(1);
    expect(applyVariables).toHaveBeenCalledWith('shop');
  });

  it('should relaunch the service of an active preview whose variables changed', async () => {
    const kit = createPreviewKit();
    const service = new PreviewVariablesChangesService(kit.variablesPort, kit.runs);
    service.onModuleInit();
    await kit.projectPreviews.save('shop', SINGLE_WEB_PREVIEW);
    await kit.start.execute({ project: 'shop', action: 'open' });
    const before = kit.processes.started.length;

    await saveVariable(kit, 'one');

    await rs.waitFor(() => expect(kit.processes.started.length).toBeGreaterThan(before));
    service.onModuleDestroy();
  });

  it.each([
    ['its code', Object.assign(new Error('boom with s3cret'), { code: 'EBUSY' }), 'EBUSY'],
    ['UNKNOWN when it has none', new Error('boom with s3cret'), 'UNKNOWN'],
    ['UNKNOWN when it is not an object', 'boom with s3cret', 'UNKNOWN'],
  ])('should log an apply that failed with %s and never its message', async (_, failure, logged) => {
    const kit = createPreviewKit();
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    rs.spyOn(kit.runs, 'applyVariables').mockRejectedValue(failure);
    const service = new PreviewVariablesChangesService(kit.variablesPort, kit.runs);
    service.onModuleInit();

    await saveVariable(kit, 'one');

    await rs.waitFor(() => expect(error).toHaveBeenCalledWith(`preview_variables_apply_failed: shop: ${logged}`));
    service.onModuleDestroy();
  });

  it('should be destroyed before it started without failing', () => {
    const kit = createPreviewKit();

    expect(() => new PreviewVariablesChangesService(kit.variablesPort, kit.runs).onModuleDestroy()).not.toThrow();
  });
});
