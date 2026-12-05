import { existsSync } from 'node:fs';

import { ServerEnvironmentService } from './server-environment.service.js';


describe('ServerEnvironmentService', () => {
  afterEach(() => {
    rs.unstubAllEnvs();
  });

  it('should read PORT and WEB_STATIC_DIR', () => {
    rs.stubEnv('PORT', '4000');
    rs.stubEnv('WEB_STATIC_DIR', ' /app/web ');

    expect(new ServerEnvironmentService().port()).toBe(4000);
    expect(new ServerEnvironmentService().staticDirectory()).toBe('/app/web');
  });

  it('should turn the web channel off only with WEB_ENABLED=false', () => {
    rs.stubEnv('WEB_ENABLED', 'false');
    expect(new ServerEnvironmentService().webEnabled()).toBe(false);
    rs.stubEnv('WEB_ENABLED', 'true');
    expect(new ServerEnvironmentService().webEnabled()).toBe(true);
    rs.stubEnv('WEB_ENABLED', '');
    expect(new ServerEnvironmentService().webEnabled()).toBe(true);
  });

  it('should default the port and serve no web app when they are unset', () => {
    rs.stubEnv('PORT', '');
    rs.stubEnv('WEB_STATIC_DIR', ' ');

    expect(new ServerEnvironmentService().port()).toBe(3000);
    expect(new ServerEnvironmentService().staticDirectory()).toBeUndefined();
  });

  it('should listen on every interface unless HOST names one', () => {
    rs.stubEnv('HOST', '');
    expect(new ServerEnvironmentService().host()).toBe('0.0.0.0');
    expect(new ServerEnvironmentService().loopbackOnly()).toBe(false);
    rs.stubEnv('HOST', ' 127.0.0.1 ');
    expect(new ServerEnvironmentService().host()).toBe('127.0.0.1');
    expect(new ServerEnvironmentService().loopbackOnly()).toBe(true);
  });

  it('should name the System32 folder of the system root, or of the usual one when it is not set', () => {
    const saved = process.env.SystemRoot;
    try {
      process.env.SystemRoot = ' D:\\WinNT ';
      expect(new ServerEnvironmentService().windowsSystemDirectory()).toBe('D:\\WinNT\\System32');

      delete process.env.SystemRoot;
      expect(new ServerEnvironmentService().windowsSystemDirectory()).toBe('C:\\Windows\\System32');
    } finally {
      if (saved !== undefined) {
        process.env.SystemRoot = saved;
      }
    }
  });

  it('should tell whether the server runs in a Docker container', () => {
    expect(new ServerEnvironmentService().runsInContainer()).toBe(existsSync('/.dockerenv'));
  });
});
