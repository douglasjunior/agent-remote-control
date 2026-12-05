import { useTemporaryDataDir } from '../../../test/temporary-data-dir.js';
import { createTestingModule } from '../../../test/testing-module.js';

import { IRuntimeSettingsPort } from './ports/runtime-settings.port.js';
import { RuntimeSettingsModule } from './runtime-settings.module.js';
import { RuntimeSettingsService } from './services/runtime-settings.service.js';


describe('RuntimeSettingsModule', () => {
  useTemporaryDataDir();

  it('should provide one resolution of the settings under the service and the port', async () => {
    const module = await createTestingModule({ imports: [RuntimeSettingsModule] }).compile();

    expect(module.get(IRuntimeSettingsPort)).toBe(module.get(RuntimeSettingsService));
    expect(module.get<IRuntimeSettingsPort>(IRuntimeSettingsPort).resolve('PORT')).toEqual({ value: 3000, source: 'default' });
    await module.close();
  });
});
