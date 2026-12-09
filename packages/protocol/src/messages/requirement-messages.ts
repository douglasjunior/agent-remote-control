/** What to do about a missing tool of the machine and what an install of one reports. */
export const REQUIREMENT_MESSAGES = {
  'requirement.unavailable': 'This install is not available on this system.',
  'requirement.gitWithXcode': 'Git comes with the Xcode Command Line Tools.',
  'requirement.gitForWindows': 'Install Git for Windows from {{url}}, then check again.',
  'requirement.gitWithPackageManager': 'Install git with your system package manager, then check again.',
  'requirement.nodeDownload': 'Install Node.js {{minimum}} or newer from {{url}}, then check again.',
  'requirement.nodeNotRunning': 'Node.js is on the PATH but does not answer node --version: pick a version in your version manager or reinstall it from {{url}}, then check again.',
  'requirement.nodeOutdated': 'Node.js {{version}} is older than {{minimum}}: update it from {{url}} or switch versions with {{manager}} ({{managerUrl}}), then check again.',
  'requirement.pnpmInstall': 'Install pnpm with npm install -g pnpm (other ways at {{url}}), then check again.',
  'requirement.pnpmStandalone': 'Install pnpm with curl -fsSL https://get.pnpm.io/install.sh | sh - (other ways at {{url}}), open a new terminal, then check again.',
  'requirement.pnpmNotRunning': 'pnpm is on the PATH but does not answer pnpm --version: reinstall it ({{url}}), then check again.',
  'requirement.pnpmOutdated': 'pnpm {{version}} is older than {{minimum}}: update it the way you installed it ({{url}}), then check again.',
  'requirement.installerStopped': 'The installer stopped with code {{code}}.',
  'requirement.notOnThisMachine': 'An installer opens on the computer that runs ARC: start it from there.',
} as const;
