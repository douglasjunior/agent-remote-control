import { ConfigModule } from '@nestjs/config';

import { resolveFromRepositoryRoot } from './repository-root.util.js';


/**
 * Loads the env file into `process.env`, where a variable already set wins, even when set to an empty text: an
 * empty `DISCORD_BOT_TOKEN=` in the environment keeps the bot off whatever the file says. `dotenv-expand` writes the
 * file's values into the object it expands against and only treats a non-empty variable as set, so it expands against
 * a copy of the environment and `ConfigModule` assigns only the variables still unset.
 *
 * `ARC_ENV_FILE` names the file: unset, the repository root's `.env`; empty, no file, as the desktop app runs it.
 */
export function loadEnvironment(envFilePath = process.env.ARC_ENV_FILE): ReturnType<typeof ConfigModule.forRoot> {
  const path = envFilePath?.trim();
  return ConfigModule.forRoot({
    envFilePath: resolveFromRepositoryRoot(path === undefined ? '.env' : path),
    ignoreEnvFile: process.env.NODE_ENV === 'test' || path === '',
    expandVariables: { processEnv: { ...process.env } as Record<string, string> },
  });
}
