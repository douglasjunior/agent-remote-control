import type { RequirementInstallName } from '@agent-remote-control/protocol/requirements';
import { hintOf } from '@agent-remote-control/protocol/server-message';


export type RequirementInstaller = {
  readonly name: RequirementInstallName;
  readonly command: string;
  readonly args: readonly string[];
};

export type RequirementHint = ReturnType<typeof hintOf>;

/** The oldest Node.js major ARC asks for: the `engines.node` of its templates, which a spec keeps in step. */
export const NODE_MINIMUM_MAJOR = 24;

/**
 * The oldest pnpm major ARC asks for: pnpm 10 switches by itself to the version a project pins in `packageManager`,
 * which every template does; an older one refuses the pinned version or ignores it.
 */
export const PNPM_MINIMUM_MAJOR = 10;

const NODE_DOWNLOAD_URL = 'https://nodejs.org/en/download';
const PNPM_INSTALL_URL = 'https://pnpm.io/installation';

/**
 * The installs the server can start, by platform. Each one opens the installer of the system, which the user finishes
 * there (`xcode-select --install` returns once macOS has opened its own window).
 */
export const REQUIREMENT_INSTALLERS: Readonly<Partial<Record<NodeJS.Platform, readonly RequirementInstaller[]>>> = {
  darwin: [{ name: 'xcode-clt', command: 'xcode-select', args: ['--install'] }],
};

/** A `git` the system ships as a stub of an installer, and the command that succeeds once the real one is there. */
export type GitStub = {
  readonly path: string;
  readonly probe: { readonly command: string; readonly args: readonly string[] };
};

/**
 * The stub `git` of each platform that has one. macOS ships `/usr/bin/git`, which opens the installer of the Command
 * Line Tools until they are there, so finding it says nothing; `xcode-select -p` fails while they are missing, without
 * opening anything. Any other `git` (Homebrew's, say) counts as it is.
 */
export const GIT_STUBS: Readonly<Partial<Record<NodeJS.Platform, GitStub>>> = {
  darwin: { path: '/usr/bin/git', probe: { command: 'xcode-select', args: ['-p'] } },
};

/** What to tell the person to do about a missing `git`, by platform. */
export const GIT_HINTS: Readonly<Partial<Record<NodeJS.Platform, () => RequirementHint>>> = {
  darwin: () => hintOf('requirement.gitWithXcode'),
  win32: () => hintOf('requirement.gitForWindows', { url: 'https://git-scm.com/download/win' }),
};

export const GIT_HINT_DEFAULT = (): RequirementHint => hintOf('requirement.gitWithPackageManager');

type NodeVersionManager = { readonly manager: string; readonly managerUrl: string };

/** The Node.js version manager to suggest for switching off an old Node.js, by platform. */
export const NODE_VERSION_MANAGERS: Readonly<Partial<Record<NodeJS.Platform, NodeVersionManager>>> = {
  win32: { manager: 'nvm-windows', managerUrl: 'https://github.com/coreybutler/nvm-windows' },
};

export const NODE_VERSION_MANAGER_DEFAULT: NodeVersionManager = { manager: 'nvm', managerUrl: 'https://github.com/nvm-sh/nvm' };

export const NODE_MISSING_HINT = (): RequirementHint => hintOf('requirement.nodeDownload', { minimum: NODE_MINIMUM_MAJOR, url: NODE_DOWNLOAD_URL });

export const NODE_NOT_RUNNING_HINT = (): RequirementHint => hintOf('requirement.nodeNotRunning', { url: NODE_DOWNLOAD_URL });

export const NODE_OUTDATED_HINT = (version: string, manager: NodeVersionManager): RequirementHint =>
  hintOf('requirement.nodeOutdated', { version, minimum: NODE_MINIMUM_MAJOR, url: NODE_DOWNLOAD_URL, ...manager });

/**
 * How to install pnpm, by platform. On macOS and Linux `npm install -g` writes to the Node.js folder, which needs an
 * administrator for the official installer and the system packages, so pnpm's standalone installer is the way; on
 * Windows npm installs for the user alone.
 */
export const PNPM_MISSING_HINTS: Readonly<Partial<Record<NodeJS.Platform, () => RequirementHint>>> = {
  win32: () => hintOf('requirement.pnpmInstall', { url: PNPM_INSTALL_URL }),
};

export const PNPM_MISSING_HINT_DEFAULT = (): RequirementHint => hintOf('requirement.pnpmStandalone', { url: PNPM_INSTALL_URL });

export const PNPM_NOT_RUNNING_HINT = (): RequirementHint => hintOf('requirement.pnpmNotRunning', { url: PNPM_INSTALL_URL });

export const PNPM_OUTDATED_HINT = (version: string): RequirementHint =>
  hintOf('requirement.pnpmOutdated', { version, minimum: PNPM_MINIMUM_MAJOR, url: PNPM_INSTALL_URL });
