import { buildAgentProcessEnv, withoutHostSecrets } from './agent-env.util.js';


describe('agent environment', () => {
  afterEach(() => {
    rs.unstubAllEnvs();
  });

  it('should leave the host\'s credentials out of the environment of a project command, and keep the rest', () => {
    rs.stubEnv('WEB_ACCESS_TOKEN', 'token');
    rs.stubEnv('DISCORD_BOT_TOKEN', 'bot');
    rs.stubEnv('LANG', 'pt_BR.UTF-8');

    const env = withoutHostSecrets();

    expect(env.WEB_ACCESS_TOKEN).toBeUndefined();
    expect(env.DISCORD_BOT_TOKEN).toBeUndefined();
    expect(env.LANG).toBe('pt_BR.UTF-8');
    expect(process.env.WEB_ACCESS_TOKEN).toBe('token');
  });

  it('should leave the host\'s variables out of the environment of an agent CLI, with PWD at its folder', () => {
    rs.stubEnv('PORT', '3000');
    rs.stubEnv('npm_config_prefix', '/x');

    const env = buildAgentProcessEnv('/work');

    expect(env.PORT).toBeUndefined();
    expect(env.npm_config_prefix).toBeUndefined();
    expect(env.PWD).toBe('/work');
  });
});
