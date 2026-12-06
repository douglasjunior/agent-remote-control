/** Why an agent could not start or stopped, how the login of an agent CLI failed and what installing a requirement reports. */
export const AGENT_MESSAGES = {
  'agent.cliMissing': '{{name}} is not installed on this computer. Install it, then press Check again in Settings › Agents.',
  'agent.authRequired': 'The {{agentId}} agent is not logged in. Authenticate it from the web interface or with /agent-auth in Discord.\n{{detail}}',
  'agent.binaryNotFound': 'The {{agentId}} agent CLI was not found in PATH ({{detail}}).',
  'agent.noInterruptedWork': 'No interrupted work: {{workId}}',
  'agentAuth.disabled': 'Agent authentication is disabled.',
  'agentAuth.noLogin': 'Agent "{{agentId}}" has no CLI login.',
  'agentAuth.cliNotFound': 'The {{agentId}} CLI was not found in PATH.',
  'agentAuth.startFailed': 'The login could not start.',
  'agentAuth.loginNotStarted': 'Could not start the {{agentId}} login.',
  'agentAuth.cliNotStarted': 'Could not start the {{agentId}} CLI.',
  'agentAuth.noCodeWaiting': 'No login is waiting for a code.',
  'agentAuth.timedOut': 'The login timed out.',
  'agentAuth.exited': 'The login exited with code {{code}}.',
  'agentAuth.stillLoggedOut': 'The login finished but the CLI still reports no login.',
  'requirement.macOnly': 'This install is only available on macOS.',
  'requirement.installerStopped': 'The installer stopped with code {{code}}.',
} as const;
