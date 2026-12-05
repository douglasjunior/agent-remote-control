import { useTemporaryDataDir } from '../../../test/temporary-data-dir.js';
import { createTestingModule } from '../../../test/testing-module.js';

import { ChildProcessesModule } from './child-processes.module.js';
import { IChildEnvironmentPort } from './ports/child-environment.port.js';
import { ChildEnvironmentService } from './services/child-environment.service.js';


describe('ChildProcessesModule', () => {
  useTemporaryDataDir();

  it('should provide the environment builder', async () => {
    const module = await createTestingModule({ imports: [ChildProcessesModule] }).compile();

    expect(module.get(IChildEnvironmentPort)).toBeInstanceOf(ChildEnvironmentService);
    await module.close();
  });
});
