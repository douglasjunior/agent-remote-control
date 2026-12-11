/** A command that installs what a lockfile pins, with the variables it needs. */
export type SetupCommand = {
  readonly command: string;
  readonly env?: Readonly<Record<string, string>>;
};

/**
 * The install each lockfile implies, in the order they are tried, each in the mode of its manager that installs what the
 * lockfile pins and never rewrites it; a project without one has nothing to install.
 */
const LOCKFILE_COMMANDS: readonly (readonly [lockfile: string, setup: SetupCommand])[] = [
  ['pnpm-lock.yaml', { command: 'pnpm install --frozen-lockfile' }],
  ['package-lock.json', { command: 'npm ci' }],
  ['yarn.lock', { command: 'yarn install --frozen-lockfile' }],
  ['bun.lock', { command: 'bun install --frozen-lockfile' }],
  ['bun.lockb', { command: 'bun install --frozen-lockfile' }],
  ['uv.lock', { command: 'uv sync --locked' }],
  ['poetry.lock', { command: 'poetry install' }],
  ['Gemfile.lock', { command: 'bundle install', env: { BUNDLE_FROZEN: 'true' } }],
  ['composer.lock', { command: 'composer install' }],
];

/** The install of what a repository's lockfile pins, or `undefined` when it has none: no package manager is assumed. */
export function inferSetupCommand(fileNames: ReadonlySet<string>): SetupCommand | undefined {
  return LOCKFILE_COMMANDS.find(([lockfile]) => fileNames.has(lockfile))?.[1];
}
