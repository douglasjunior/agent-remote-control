import { existsSync } from 'node:fs';

import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';

import { ServerEnvironmentService } from './server-environment.service.js';


describe('ServerEnvironmentService', () => {
  const environment = (values: ConstructorParameters<typeof StubRuntimeSettings>[0] = {}) => new ServerEnvironmentService(new StubRuntimeSettings(values));

  it('should read PORT and WEB_STATIC_DIR', () => {
    expect(environment({ PORT: 4000, WEB_STATIC_DIR: ' /app/web ' }).port()).toBe(4000);
    expect(environment({ PORT: 4000, WEB_STATIC_DIR: ' /app/web ' }).staticDirectory()).toBe('/app/web');
  });

  it('should tell whether the web channel is on', () => {
    expect(environment({ WEB_ENABLED: false }).webEnabled()).toBe(false);
    expect(environment({ WEB_ENABLED: true }).webEnabled()).toBe(true);
    expect(environment().webEnabled()).toBe(true);
  });

  it('should default the port and serve no web app when they are unset', () => {
    expect(environment().port()).toBe(3000);
    expect(environment({ WEB_STATIC_DIR: ' ' }).staticDirectory()).toBeUndefined();
  });

  it('should listen on every interface unless HOST names one', () => {
    expect(environment().host()).toBe('0.0.0.0');
    expect(environment().loopbackOnly()).toBe(false);
    expect(environment({ HOST: '127.0.0.1' }).host()).toBe('127.0.0.1');
    expect(environment({ HOST: '127.0.0.1' }).loopbackOnly()).toBe(true);
  });

  it('should keep the values the server started with, whatever is saved afterwards', () => {
    const settings = new RuntimeSettingsService();
    settings.replaceSaved({ PORT: 4000, WEB_ENABLED: false });
    settings.markStarted();
    settings.replaceSaved({ PORT: 5000, WEB_ENABLED: true });

    const started = new ServerEnvironmentService(settings);

    expect(started.port()).toBe(4000);
    expect(started.webEnabled()).toBe(false);
  });

  it('should name the System32 folder of the system root, or of the usual one when it is not set', () => {
    const saved = process.env.SystemRoot;
    try {
      process.env.SystemRoot = ' D:\\WinNT ';
      expect(environment().windowsSystemDirectory()).toBe('D:\\WinNT\\System32');

      delete process.env.SystemRoot;
      expect(environment().windowsSystemDirectory()).toBe('C:\\Windows\\System32');
    } finally {
      if (saved !== undefined) {
        process.env.SystemRoot = saved;
      }
    }
  });

  it('should tell whether the server runs in a Docker container', () => {
    expect(environment().runsInContainer()).toBe(existsSync('/.dockerenv'));
  });
});
