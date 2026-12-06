import { buildServerLaunch, ServerLaunchInputs } from './server-launch.js';


const inputs: ServerLaunchInputs = {
  entry: '/app/server/dist/main.js',
  nodePath: '/usr/bin/node',
  dataDir: '/data',
  workspaceDir: '/projects',
  port: 4317,
  lanAccess: false,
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
        HOST: '127.0.0.1',
        WEB_STATIC_DIR: '/app/web',
        WEB_ALLOWED_ORIGINS: 'app://arc',
      },
    });
  });

  it('should accept several renderer origins, as the development window adds its own', () => {
    expect(buildServerLaunch({ ...inputs, allowedOrigins: ['app://arc', 'http://localhost:5174'] }).env.WEB_ALLOWED_ORIGINS).toBe('app://arc,http://localhost:5174');
  });

  it('should listen on every address when LAN access is on', () => {
    expect(buildServerLaunch({ ...inputs, lanAccess: true }).env.HOST).toBe('0.0.0.0');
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
