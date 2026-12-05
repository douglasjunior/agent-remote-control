import { createTestingModule } from '../../../test/testing-module.js';

import { LoginShellPathSourceAdapter } from './adapters/login-shell-path-source.adapter.js';
import { WindowsRegistryPathSourceAdapter } from './adapters/windows-registry-path-source.adapter.js';
import { PathsModule } from './paths.module.js';
import { IUserPathSourcePort } from './ports/user-path-source.port.js';
import { IUserPathPort } from './ports/user-path.port.js';
import { UserPathService } from './services/user-path.service.js';


describe('PathsModule', () => {
  const platform = process.platform;

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: platform });
  });

  it.each([
    ['linux', LoginShellPathSourceAdapter],
    ['darwin', LoginShellPathSourceAdapter],
    ['win32', WindowsRegistryPathSourceAdapter],
  ])('should read the user PATH on %s with the matching source', async (name, source) => {
    Object.defineProperty(process, 'platform', { value: name });
    const module = await createTestingModule({ imports: [PathsModule] }).compile();

    expect(module.get(IUserPathSourcePort)).toBeInstanceOf(source);
    expect(module.get(IUserPathPort)).toBeInstanceOf(UserPathService);
    await module.close();
  });
});
