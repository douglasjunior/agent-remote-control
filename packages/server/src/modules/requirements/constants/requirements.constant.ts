import type { RequirementInstallName } from '@agent-remote-control/protocol/requirements';
import { hintOf } from '@agent-remote-control/protocol/server-message';


export type RequirementInstaller = {
  readonly name: RequirementInstallName;
  readonly command: string;
  readonly args: readonly string[];
};

export type RequirementHint = ReturnType<typeof hintOf>;

/** The oldest Node.js major ARC asks for, the one the projects it creates are built and tested on. */
export const NODE_MINIMUM_MAJOR = 24;

const NODE_DOWNLOAD_URL = 'https://nodejs.org/en/download';

/**
 * The installs the server can start, by platform. Each one opens the installer of the system, which the user finishes
 * there (`xcode-select --install` returns once macOS has opened its own window).
 */
export const REQUIREMENT_INSTALLERS: Readonly<Partial<Record<NodeJS.Platform, readonly RequirementInstaller[]>>> = {
  darwin: [{ name: 'xcode-clt', command: 'xcode-select', args: ['--install'] }],
};

export type RequirementProbe = {
  readonly command: string;
  readonly args: readonly string[];
};

/**
 * A command that must also succeed for the `git` on the `PATH` to count, by platform. macOS ships `/usr/bin/git` as a
 * stub that opens the installer of the Command Line Tools until they are there, so its presence alone says nothing;
 * `xcode-select -p` fails while they are missing, without opening anything.
 */
export const GIT_PROBES: Readonly<Partial<Record<NodeJS.Platform, RequirementProbe>>> = {
  darwin: { command: 'xcode-select', args: ['-p'] },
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

export const PNPM_MISSING_HINT = (): RequirementHint => hintOf('requirement.pnpmInstall', { url: 'https://pnpm.io/installation' });
