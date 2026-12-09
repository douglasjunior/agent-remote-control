import { SETTING_SCHEMAS } from '@agent-remote-control/protocol/settings';

import { SETTING_KEYS, SETTINGS_CATALOG } from './settings-catalog.constant.js';


describe('SETTINGS_CATALOG', () => {
  it('should define every setting of the protocol, overriding the variable of its name', () => {
    expect(SETTING_KEYS).toEqual(Object.keys(SETTING_SCHEMAS));
    for (const key of SETTING_KEYS) {
      expect(SETTINGS_CATALOG[key]).toMatchObject({ key, env: key, schema: SETTING_SCHEMAS[key] });
    }
  });

  it.each(SETTING_KEYS)('should give %s a default its own schema accepts', (key) => {
    const { schema, defaultValue } = SETTINGS_CATALOG[key];

    expect(schema.parse(defaultValue)).toEqual(defaultValue);
  });

  it('should apply on restart only what the server or the agent CLIs read as they start', () => {
    expect(SETTING_KEYS.filter(key => SETTINGS_CATALOG[key].apply === 'restart' && !SETTINGS_CATALOG[key].envOnly)).toEqual([
      'WORKSPACE_DIR',
      'PORT',
      'HOST',
      'WEB_ENABLED',
      'WEB_ACCESS_TOKEN',
      'STT_PROVIDER',
      'AGENT_CLI_CREDENTIAL_STORE',
      'CODEX_PATH',
      'CODEX_CONFIG',
      'CURSOR_API_ENDPOINT',
      'CURSOR_AUTH_TOKEN',
    ]);
    expect(SETTINGS_CATALOG.STT_PROVIDER.options).toEqual(['whisper-cpp', 'none']);
    expect(SETTINGS_CATALOG.HOST.options).toEqual(['0.0.0.0', '127.0.0.1']);
  });

  it('should leave only the environment to set what is read before the database opens', () => {
    expect(SETTING_KEYS.filter(key => SETTINGS_CATALOG[key].envOnly)).toEqual([
      'DATA_DIR',
      'ARC_ENV_FILE',
      'ARC_RESOURCES_DIR',
      'WEB_STATIC_DIR',
      'ARC_APP_MANAGED_SETTINGS',
    ]);
    expect(SETTING_KEYS.filter(key => SETTINGS_CATALOG[key].group === 'system')).toHaveLength(5);
  });

  it('should keep secrets for the tokens', () => {
    expect(SETTING_KEYS.filter(key => SETTINGS_CATALOG[key].kind === 'secret')).toEqual(['WEB_ACCESS_TOKEN', 'DISCORD_BOT_TOKEN', 'CURSOR_AUTH_TOKEN']);
  });
});
