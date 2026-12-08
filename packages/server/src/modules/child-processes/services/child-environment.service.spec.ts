import { SETTING_KEYS, SETTINGS_CATALOG } from '../../settings/constants/settings-catalog.constant.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';

import { ChildEnvironmentService } from './child-environment.service.js';


describe('ChildEnvironmentService', () => {
  const service = (values: ConstructorParameters<typeof StubRuntimeSettings>[0] = {}) => new ChildEnvironmentService(new StubRuntimeSettings(values));

  afterEach(() => {
    rs.unstubAllEnvs();
  });

  it('should keep the variables of the server that are not its own', () => {
    rs.stubEnv('SSH_AUTH_SOCK', '/tmp/ssh-agent.socket');
    rs.stubEnv('PATH', '/usr/bin');

    expect(service().build()).toMatchObject({ SSH_AUTH_SOCK: '/tmp/ssh-agent.socket', PATH: '/usr/bin' });
  });

  it('should withhold every variable of the catalog, secrets included', () => {
    for (const key of SETTING_KEYS) {
      rs.stubEnv(SETTINGS_CATALOG[key].env, 'value');
    }

    const env = service().build();

    expect(SETTING_KEYS.filter(key => SETTINGS_CATALOG[key].env in env)).toEqual([]);
    expect(SETTING_KEYS.some(key => SETTINGS_CATALOG[key].kind === 'secret')).toBe(true);
  });

  it('should withhold the variables of the shell and the package manager that started the server', () => {
    rs.stubEnv('FORCE_COLOR', '1');
    rs.stubEnv('PWD', '/home/user/host-app');
    rs.stubEnv('OLDPWD', '/home/user');
    rs.stubEnv('INIT_CWD', '/home/user/host-app');
    rs.stubEnv('PROJECT_CWD', '/home/user/host-app');
    rs.stubEnv('npm_package_name', 'host-app');

    const env = service().build();

    expect(Object.keys(env).filter(name => ['PWD', 'OLDPWD', 'INIT_CWD', 'PROJECT_CWD', 'FORCE_COLOR'].includes(name) || name.startsWith('npm_'))).toEqual([]);
  });

  it('should point PWD at the directory of the child', () => {
    expect(service().build({ cwd: '/work' }).PWD).toBe('/work');
  });

  it('should pass the settings the child asks for under their variable names, as the server started with them', () => {
    const env = service({ AGENT_CLI_CREDENTIAL_STORE: 'file', CURSOR_API_ENDPOINT: '', PORT: 4000 })
      .build({ settings: ['AGENT_CLI_CREDENTIAL_STORE', 'CURSOR_API_ENDPOINT', 'PORT'] });

    expect(env).toMatchObject({ AGENT_CLI_CREDENTIAL_STORE: 'file', PORT: '4000' });
    expect(env).not.toHaveProperty('CURSOR_API_ENDPOINT');
  });

  it('should never pass a secret, even when the child asks for it', () => {
    expect(service({ CURSOR_AUTH_TOKEN: 'token' }).build({ settings: ['CURSOR_AUTH_TOKEN'] })).not.toHaveProperty('CURSOR_AUTH_TOKEN');
  });

  it('should let a default give way to the environment of the server, and a variable win over everything', () => {
    rs.stubEnv('SKILL_CHAR_BUDGET', '20000');

    const env = service().build({ defaults: { SKILL_CHAR_BUDGET: '100000', OTHER: 'default' }, variables: { OTHER: 'set', PWD: '/set' }, cwd: '/work' });

    expect(env).toMatchObject({ SKILL_CHAR_BUDGET: '20000', OTHER: 'set', PWD: '/set' });
  });
});
