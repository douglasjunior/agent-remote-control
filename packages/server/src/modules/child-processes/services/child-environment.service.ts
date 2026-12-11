import { Inject, Injectable } from '@nestjs/common';

import { IUserShellPort } from '../../paths/ports/user-shell.port.js';
import { SETTING_KEYS, SETTINGS_CATALOG } from '../../settings/constants/settings-catalog.constant.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import type { ChildEnvironmentOptions, IChildEnvironmentPort } from '../ports/child-environment.port.js';


/** Every variable of the catalog is the server's own, and a secret added to the catalog is held back with no further step. */
const CATALOG_VARIABLES: ReadonlySet<string> = new Set(SETTING_KEYS.map(key => SETTINGS_CATALOG[key].env));

/**
 * Exported by what started the server, for the server itself: the directories of the shell and the package manager are
 * wrong for a child in another directory, and `FORCE_COLOR` (`pnpm dev`, which prints the server's output to a
 * terminal) would put escape codes in the output of a child, which the server reads through a pipe.
 */
const LAUNCHER_VARIABLES: ReadonlySet<string> = new Set(['PWD', 'OLDPWD', 'INIT_CWD', 'PROJECT_CWD', 'FORCE_COLOR']);
const LAUNCHER_PREFIX = 'npm_';

@Injectable()
export class ChildEnvironmentService implements IChildEnvironmentPort {
  constructor(
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
    @Inject(IUserShellPort) private readonly userShell: IUserShellPort,
  ) {}

  build({ settings = [], defaults = {}, variables = {}, cwd }: ChildEnvironmentOptions = {}): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {};
    // eslint-disable-next-line no-restricted-properties -- the base of every child's environment, minus the catalog
    for (const [name, value] of Object.entries({ ...this.userShell.variables(), ...process.env })) {
      if (!CATALOG_VARIABLES.has(name) && !LAUNCHER_VARIABLES.has(name) && !name.startsWith(LAUNCHER_PREFIX)) {
        env[name] = value;
      }
    }
    for (const key of settings) {
      const { kind, env: name } = SETTINGS_CATALOG[key];
      const text = String(this.settings.started(key));
      if (kind !== 'secret' && text !== '') {
        env[name] = text;
      }
    }
    if (cwd !== undefined) {
      env.PWD = cwd;
    }
    return { ...defaults, ...env, ...variables };
  }
}
