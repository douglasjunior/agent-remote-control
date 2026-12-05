/** Older installations only ship `cursor-agent`; the generic `agent` comes last because it may belong to another tool. */
export const CURSOR_BINARIES = ['cursor-agent', 'agent'] as const;

export type AgentCli = {
  readonly displayName: string;
  /** The names its CLI can have on the `PATH`, in the order they are tried. */
  readonly binaries: readonly string[];
};

/** The CLI of each agent, by agent id. */
export const AGENT_CLIS: Readonly<Record<string, AgentCli>> = {
  agy: { displayName: 'Antigravity', binaries: ['agy'] },
  claude: { displayName: 'Claude Code', binaries: ['claude'] },
  codex: { displayName: 'OpenAI Codex', binaries: ['codex'] },
  copilot: { displayName: 'GitHub Copilot', binaries: ['copilot'] },
  cursor: { displayName: 'Cursor', binaries: CURSOR_BINARIES },
  opencode: { displayName: 'OpenCode', binaries: ['opencode'] },
};
