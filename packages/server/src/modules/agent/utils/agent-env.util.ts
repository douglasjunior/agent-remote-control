const HOST_ONLY_ENV_VARS = new Set([
  'DISCORD_BOT_TOKEN',
  'DISCORD_GUILD_ID',
  'WORKSPACE_DIR',
  'DATA_DIR',
  'SESSION_IDLE_TIMEOUT_MS',
  'QUESTION_TIMEOUT_MS',
  'PORT',
  'HOST',
  'WEB_ACCESS_TOKEN',
  'ARC_ENV_FILE',
  'PWD',
  'OLDPWD',
  'INIT_CWD',
  'PROJECT_CWD',
]);

const HOST_ONLY_ENV_PREFIX = 'npm_';

/** The host's credentials, which no child process needs. */
const HOST_SECRET_ENV_VARS = ['DISCORD_BOT_TOKEN', 'WEB_ACCESS_TOKEN'];

/** The server's environment without the host's credentials, for the commands it runs in a project. */
export function withoutHostSecrets(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const result = { ...env };
  for (const key of HOST_SECRET_ENV_VARS) {
    delete result[key];
  }
  return result;
}

/**
 * Environment for an agent CLI subprocess without the host application's credentials and
 * directory, with `PWD` pointing at the subprocess `cwd`.
 */
export function buildAgentProcessEnv(cwd: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (HOST_ONLY_ENV_VARS.has(key) || key.startsWith(HOST_ONLY_ENV_PREFIX)) {
      continue;
    }
    env[key] = value;
  }
  env.PWD = cwd;
  return env;
}
