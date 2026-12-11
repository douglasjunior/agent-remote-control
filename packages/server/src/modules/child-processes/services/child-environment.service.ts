import { Inject, Injectable } from '@nestjs/common';

import { SETTINGS_CATALOG } from '../../settings/constants/settings-catalog.constant.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import type { ChildEnvironmentOptions, IChildEnvironmentPort } from '../ports/child-environment.port.js';
import { IUserShellPort } from '../ports/user-shell.port.js';
import { withoutCatalogVariables } from '../utils/server-variables.util.js';


@Injectable()
export class ChildEnvironmentService implements IChildEnvironmentPort {
  constructor(
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
    @Inject(IUserShellPort) private readonly userShell: IUserShellPort,
  ) {}

  build({ settings = [], defaults = {}, variables = {}, cwd }: ChildEnvironmentOptions = {}): NodeJS.ProcessEnv {
    const env = withoutCatalogVariables(this.userShell.environment());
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
