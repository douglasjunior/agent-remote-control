import { useTemporaryDataDir } from '../../../test/temporary-data-dir.js';
import { createTestingModule } from '../../../test/testing-module.js';

import { OsLanAddressAdapter } from './adapters/os-lan-address.adapter.js';
import { ProcessTerminalAdapter } from './adapters/process-terminal.adapter.js';
import { ILanAddressPort } from './ports/lan-address.port.js';
import { ITerminalPort } from './ports/terminal.port.js';
import { StartupBannerModule } from './startup-banner.module.js';


describe('StartupBannerModule', () => {
  useTemporaryDataDir();

  it('should bind the terminal port and the LAN address port to their adapters', async () => {
    const module = await createTestingModule({ imports: [StartupBannerModule] }).compile();

    expect(module.get(ITerminalPort)).toBeInstanceOf(ProcessTerminalAdapter);
    expect(module.get(ILanAddressPort)).toBeInstanceOf(OsLanAddressAdapter);
    await module.close();
  });
});
