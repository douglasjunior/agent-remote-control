/** Older installations only ship `cursor-agent`; the generic `agent` comes last because it may belong to another tool. */
export const CURSOR_BINARIES = ['cursor-agent', 'agent'] as const;

export type AgentCli = {
  readonly displayName: string;
  /** The names its CLI can have on the `PATH`, in the order they are tried. */
  readonly binaries: readonly string[];
  /** The setting that holds a path chosen for the CLI, which wins over the `PATH` while the file exists. */
  readonly pathSetting?: 'CODEX_PATH';
  /**
   * Its bridge runs the path directly, without a shell, so on Windows the path found gives way to what can run: an npm
   * `.cmd` shim to its target, and a `.exe` that is a real executable. Without it the path is used as found (the Codex
   * bridge spawns `CODEX_PATH` with a shell on Windows, so a `codex.cmd` shim runs as it is).
   */
  readonly runsWithoutShell?: boolean;
};

/** The CLI of each agent, by agent id. */
export const AGENT_CLIS: Readonly<Record<string, AgentCli>> = {
  agy: { displayName: 'Antigravity', binaries: ['agy'] },
  claude: { displayName: 'Claude Code', binaries: ['claude'], runsWithoutShell: true },
  codex: { displayName: 'OpenAI Codex', binaries: ['codex'], pathSetting: 'CODEX_PATH' },
  copilot: { displayName: 'GitHub Copilot', binaries: ['copilot'] },
  cursor: { displayName: 'Cursor', binaries: CURSOR_BINARIES },
  opencode: { displayName: 'OpenCode', binaries: ['opencode'] },
};
