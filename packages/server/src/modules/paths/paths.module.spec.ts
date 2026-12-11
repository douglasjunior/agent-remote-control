import { createTestingModule } from '../../../test/testing-module.js';

import { LoginShellSourceAdapter } from './adapters/login-shell-source.adapter.js';
import { WindowsRegistryShellSourceAdapter } from './adapters/windows-registry-shell-source.adapter.js';
import { PathsModule } from './paths.module.js';
import { IUserShellSourcePort } from './ports/user-shell-source.port.js';
import { IUserShellPort } from './ports/user-shell.port.js';
import { UserShellService } from './services/user-shell.service.js';


describe('PathsModule', () => {
  const platform = process.platform;

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: platform });
  });

  it.each([
    ['linux', LoginShellSourceAdapter],
    ['darwin', LoginShellSourceAdapter],
    ['win32', WindowsRegistryShellSourceAdapter],
  ])('should read the user shell on %s with the matching source', async (name, source) => {
    Object.defineProperty(process, 'platform', { value: name });
    const module = await createTestingModule({ imports: [PathsModule] }).compile();

    expect(module.get(IUserShellSourcePort)).toBeInstanceOf(source);
    expect(module.get(IUserShellPort)).toBeInstanceOf(UserShellService);
    await module.close();
  });
});
