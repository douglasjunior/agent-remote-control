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

  it('should default the port and serve no web app when they are unset', () => {
    rs.stubEnv('PORT', '');
    rs.stubEnv('WEB_STATIC_DIR', ' ');

    expect(new ServerEnvironmentService().port()).toBe(3000);
    expect(new ServerEnvironmentService().staticDirectory()).toBeUndefined();
  });
});
