import type { RequirementInstallName } from '@agent-remote-control/protocol/requirements';
import { hintOf } from '@agent-remote-control/protocol/server-message';


export type RequirementInstaller = {
  readonly name: RequirementInstallName;
  readonly command: string;
  readonly args: readonly string[];
};

export type GitHint = ReturnType<typeof hintOf>;

/**
 * The installs the server can start, by platform. Each one opens the installer of the system, which the user finishes
 * there (`xcode-select --install` returns once macOS has opened its own window).
 */
export const REQUIREMENT_INSTALLERS: Readonly<Partial<Record<NodeJS.Platform, readonly RequirementInstaller[]>>> = {
  darwin: [{ name: 'xcode-clt', command: 'xcode-select', args: ['--install'] }],
};

/** What to tell the person to do about a missing `git`, by platform. */
export const GIT_HINTS: Readonly<Partial<Record<NodeJS.Platform, () => GitHint>>> = {
  darwin: () => hintOf('requirement.gitWithXcode'),
  win32: () => hintOf('requirement.gitForWindows', { url: 'https://git-scm.com/download/win' }),
};

export const GIT_HINT_DEFAULT = (): GitHint => hintOf('requirement.gitWithPackageManager');
