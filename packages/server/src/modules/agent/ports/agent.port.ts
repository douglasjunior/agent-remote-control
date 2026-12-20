import { CodedError, messageOf } from '@agent-remote-control/protocol/server-message';


export type AgentUpdate = { readonly kind: 'text'; readonly text: string };

export type AgentToolStatus = 'pending' | 'in_progress' | 'completed' | 'failed';

export type AgentActivity =
  | {
    /** A block of what the agent wrote, whole at every change and as it wrote it, protocol tags included. */
    readonly kind: 'thought';
    readonly id: string;
    readonly text: string;
    /** The block is closed: the agent went on to something else. */
    readonly final?: boolean;
    /** The agent's reasoning, which is not part of its answer. */
    readonly reasoning?: boolean;
  }
  | { readonly kind: 'cancelled'; readonly id: string }
  | {
    readonly kind: 'tool';
    readonly toolCallId: string;
    readonly title: string;
    readonly status: AgentToolStatus;
    readonly result?: string;
    readonly details?: string;
  };

export type AgentUsage = {
  readonly totalTokens: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly thoughtTokens?: number;
  readonly cachedReadTokens?: number;
  readonly cachedWriteTokens?: number;
};

export type AgentQuotaBucket = {
  readonly id: string;
  readonly name: string;
  readonly window: string;
  readonly remainingFraction: number;
  readonly resetTime?: string;
  readonly description?: string;
};

export type AgentQuotaGroup = {
  readonly name: string;
  readonly description?: string;
  readonly buckets: readonly AgentQuotaBucket[];
};

export type AgentQuota = {
  readonly description?: string;
  readonly groups: readonly AgentQuotaGroup[];
};

export type AgentModelInfo = {
  readonly modelId: string;
  readonly name: string;
  readonly displayName: string;
  readonly description?: string;
};

export type AgentModelState = {
  readonly availableModels: readonly AgentModelInfo[];
  readonly currentModelId: string;
};

export type AgentEffortInfo = {
  readonly effortId: string;
  readonly name: string;
  readonly description?: string;
};

export type AgentEffortState = {
  readonly availableEfforts: readonly AgentEffortInfo[];
  readonly currentEffortId: string;
};

export type AgentConfig = {
  readonly modelId?: string;
  readonly effortId?: string;
};

/** A Streamable HTTP MCP server the agent CLI connects to for the tools of one session. */
export type AgentMcpServer = {
  readonly name: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
};

export type AgentSessionOptions = {
  readonly mcpServers?: readonly AgentMcpServer[];
};

/**
 * The outcome of a text sent into the running prompt: `injected` reached it, `not_running` found no prompt running
 * (the text was not delivered), `unsupported` comes from an agent without steering, and `failed` from an error.
 */
export type SteeringOutcome = 'injected' | 'not_running' | 'unsupported' | 'failed';

export class PromptCancelledError extends Error {
  constructor() {
    super('Prompt cancelled by user');
    this.name = 'PromptCancelledError';
  }
}

/** A failure that waiting cannot fix: the person has to act first, so a turn that hits it is not retried. */
export abstract class PermanentAgentError extends CodedError {
  readonly permanent = true;
}

/** `session/new` was refused because the agent CLI has no valid login. */
export class AgentAuthRequiredError extends PermanentAgentError {
  constructor(readonly agentId: string, detail: string) {
    super(messageOf('agent.authRequired', { agentId, detail }));
    this.name = 'AgentAuthRequiredError';
  }
}

/** The agent's CLI takes no MCP server over HTTP, through which every session gets its agent tools. */
export class AgentHttpMcpUnsupportedError extends PermanentAgentError {
  constructor(displayName: string) {
    super(messageOf('agent.httpMcpUnsupported', { name: displayName }));
    this.name = 'AgentHttpMcpUnsupportedError';
  }
}

/** The agent's CLI does not resolve on this machine, so nothing was spawned. */
export class AgentCliMissingError extends PermanentAgentError {
  constructor(displayName: string) {
    super(messageOf('agent.cliMissing', { name: displayName }));
    this.name = 'AgentCliMissingError';
  }
}

export interface IAgentPort {
  readonly agentName: string;
  readonly lastAgentMessage: string;
  readonly currentSessionId?: string;
  readonly supportsSteering: boolean;
  /** `loadSession` keeps the directory the session was created in and ignores the one it is given. */
  readonly keepsSessionDirectory: boolean;
  getLastRoundUsage(): Promise<AgentUsage | undefined>;
  /** Resolves `undefined` when the agent does not expose quota or the query fails. */
  getQuota(): Promise<AgentQuota | undefined>;
  connect(): Promise<void>;
  /** `options.mcpServers` given to an agent that advertised no HTTP MCP servers in `initialize` fail with `AgentHttpMcpUnsupportedError`. */
  createSession(cwd: string, options?: AgentSessionOptions): Promise<void>;
  /** The agent process forgets the MCP servers of the session it loads, so the caller sends them again. */
  loadSession(cwd: string, sessionId: string, options?: AgentSessionOptions): Promise<boolean>;
  prompt(text: string): AsyncGenerator<AgentUpdate>;
  cancel(): Promise<void>;
  /** Only `injected` delivers the text; on any other outcome the caller still holds it. */
  sendSteeringPrompt(text: string): Promise<SteeringOutcome>;
  onActivity(listener: (activity: AgentActivity) => void): () => void;
  closeSession(): Promise<void>;
  disconnect(): Promise<void>;
  getAvailableModels(): AgentModelState | null;
  getAvailableEffortsForModel(
    modelId: string,
  ): Promise<AgentEffortState | null>;
  setConfig(config: AgentConfig): Promise<void>;
}

export const IAgentPort = Symbol('IAgentPort');
