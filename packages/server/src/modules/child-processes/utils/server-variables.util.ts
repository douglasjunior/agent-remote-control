import { SETTING_KEYS, SETTINGS_CATALOG } from '../../settings/constants/settings-catalog.constant.js';


/** Every variable of the catalog is the server's own, and a secret added to the catalog is held back with no further step. */
const CATALOG_VARIABLES: ReadonlySet<string> = new Set(SETTING_KEYS.map(key => SETTINGS_CATALOG[key].env));

/**
 * Exported by what started the server, for the server itself: the directories of the shell and the package manager are
 * wrong for a child in another directory, and `FORCE_COLOR` (`pnpm dev`, which prints the server's output to a
 * terminal) would put escape codes in the output of a child, which the server reads through a pipe.
 */
const LAUNCHER_VARIABLES: ReadonlySet<string> = new Set(['PWD', 'OLDPWD', 'INIT_CWD', 'PROJECT_CWD', 'FORCE_COLOR']);
const LAUNCHER_PREFIX = 'npm_';

function without(env: NodeJS.ProcessEnv, excluded: (name: string) => boolean): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !excluded(name)));
}

/** `env` without the variables the server reads for itself: the settings catalog, secrets included. */
export function withoutCatalogVariables(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return without(env, name => CATALOG_VARIABLES.has(name));
}

/** The server's environment without what the shell or the package manager that started it exported. */
export function withoutLauncherVariables(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return without(env, name => LAUNCHER_VARIABLES.has(name) || name.startsWith(LAUNCHER_PREFIX));
}

/** The server's environment without its own variables, for a process that is not one of its children. */
export function withoutServerVariables(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return withoutCatalogVariables(withoutLauncherVariables(env));
}
