/** The install command each lockfile implies, in the order they are tried; a project without one has nothing to install. */
const LOCKFILE_COMMANDS: readonly (readonly [lockfile: string, command: string])[] = [
  ['pnpm-lock.yaml', 'pnpm install --frozen-lockfile'],
  ['package-lock.json', 'npm ci'],
  ['yarn.lock', 'yarn install'],
  ['bun.lock', 'bun install --frozen-lockfile'],
  ['bun.lockb', 'bun install --frozen-lockfile'],
  ['uv.lock', 'uv sync'],
  ['poetry.lock', 'poetry install'],
  ['Gemfile.lock', 'bundle install'],
  ['composer.lock', 'composer install'],
];

/** The command that installs what a repository's lockfile pins, or `undefined` when it has none: no package manager is assumed. */
export function inferSetupCommand(fileNames: ReadonlySet<string>): string | undefined {
  return LOCKFILE_COMMANDS.find(([lockfile]) => fileNames.has(lockfile))?.[1];
}
