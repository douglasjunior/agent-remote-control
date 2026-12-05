import { join } from 'node:path';

import { resolveAppLayout, userDataFolder } from './app-layout.js';


describe('resolveAppLayout', () => {
  it('should point at the builds of the repository in development, with the given Node.js', () => {
    const layout = resolveAppLayout({
      isPackaged: false,
      platform: 'linux',
      resourcesPath: '/electron/resources',
      moduleDir: '/repo/packages/desktop/dist',
      developmentNode: '/usr/local/bin/node',
    });

    expect(layout).toEqual({
      serverEntry: join('/repo/packages', 'server', 'dist', 'main.js'),
      nodePath: '/usr/local/bin/node',
      webDir: join('/repo/packages', 'web', 'dist'),
    });
  });

  it('should fall back to node on the PATH in development', () => {
    const layout = resolveAppLayout({ isPackaged: false, platform: 'linux', resourcesPath: '/r', moduleDir: '/repo/packages/desktop/dist' });

    expect(layout.nodePath).toBe('node');
    expect(layout.toolchainDir).toBeUndefined();
  });

  it.each([
    ['linux', 'node'],
    ['darwin', 'node'],
    ['win32', 'node.exe'],
  ] as const)('should use the bundled toolchain and resources of the installed app on %s', (platform, executable) => {
    const layout = resolveAppLayout({ isPackaged: true, platform, resourcesPath: '/app/resources', moduleDir: '/app/resources/app.asar/dist' });

    expect(layout).toEqual({
      serverEntry: join('/app/resources', 'server', 'dist', 'main.js'),
      nodePath: join('/app/resources', 'toolchain', 'bin', executable),
      webDir: join('/app/resources', 'web'),
      toolchainDir: join('/app/resources', 'toolchain'),
    });
  });
});

describe('userDataFolder', () => {
  it('should keep the installed app and the app run from source in separate folders', () => {
    expect(userDataFolder('/home/ana/.config', true)).toBe(join('/home/ana/.config', 'Agent Remote Control'));
    expect(userDataFolder('/home/ana/.config', false)).toBe(join('/home/ana/.config', 'Agent Remote Control Dev'));
  });
});
