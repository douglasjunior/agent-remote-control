import { DESKTOP_CHANGEABLE_SETTINGS } from '@agent-remote-control/protocol/desktop-api';

import { APP_MANAGED_SETTINGS, buildServerLaunch, ServerLaunchInputs } from './server-launch.js';


const inputs: ServerLaunchInputs = {
  entry: '/app/server/dist/main.js',
  nodePath: '/usr/bin/node',
  dataDir: '/data',
  workspaceDir: '/projects',
  port: 4317,
  webStaticDir: '/app/web',
  allowedOrigins: ['app://arc'],
};

describe('buildServerLaunch', () => {
  it('should configure the server only through its environment, on loopback, without a .env file', () => {
    expect(buildServerLaunch(inputs)).toEqual({
      entry: '/app/server/dist/main.js',
      nodePath: '/usr/bin/node',
      env: {
        ARC_ENV_FILE: '',
        DATA_DIR: '/data',
        WORKSPACE_DIR: '/projects',
        PORT: '4317',
        WEB_ENABLED: 'true',
        WEB_ALLOWED_ORIGINS: 'app://arc',
        ARC_APP_MANAGED_SETTINGS: 'WORKSPACE_DIR,PORT,WEB_ENABLED,WEB_ALLOWED_ORIGINS',
        HOST: '127.0.0.1',
        WEB_STATIC_DIR: '/app/web',
      },
    });
  });

  it('should pass a value for every setting it manages, among them those the renderer changes through the app', () => {
    const { env } = buildServerLaunch(inputs);

    expect(APP_MANAGED_SETTINGS.filter(key => env[key] === undefined)).toEqual([]);
    expect(DESKTOP_CHANGEABLE_SETTINGS.filter(key => !(APP_MANAGED_SETTINGS as readonly string[]).includes(key))).toEqual([]);
  });

  it('should accept several renderer origins, as the development window adds its own', () => {
    expect(buildServerLaunch({ ...inputs, allowedOrigins: ['app://arc', 'http://localhost:5174'] }).env.WEB_ALLOWED_ORIGINS).toBe('app://arc,http://localhost:5174');
  });

  it('should pass the toolchain folder when there is one', () => {
    expect(buildServerLaunch({ ...inputs, toolchainDir: '/app/toolchain' }).env.ARC_TOOLCHAIN_DIR).toBe('/app/toolchain');
  });

  it('should point Corepack at its cache without a prompt', () => {
    const { env } = buildServerLaunch({ ...inputs, corepackHome: '/data/corepack' });

    expect(env.COREPACK_HOME).toBe('/data/corepack');
    expect(env.COREPACK_ENABLE_DOWNLOAD_PROMPT).toBe('0');
  });
});
