export interface AgentSession {
  readonly role: string;
  readonly agentId: string;
  readonly sessionId: string;
  readonly projectName: string | null;
  /** The task the session works on; `null` for the session a role keeps in a project for work without an artifact. */
  readonly artifactId: string | null;
  /** When the last delegation in this session on its artifact ended: what changed on the artifact since, the session has not seen. */
  readonly workEndedAt?: string;
  /**
   * Set until the session shows the agent at work on a prompt (a thought, a tool call, or the prompt ending): nothing
   * says the instructions of an unanswered session reached the agent.
   */
  readonly unanswered?: true;
  /** The folder the session was created in, recorded for an agent that keeps it on `session/load`; absent for the other agents and for sessions stored before it was recorded. */
  readonly cwd?: string;
  /** Fingerprint of the system prompt this session was last sent; absent when unknown, as in sessions stored before it was recorded. */
  readonly promptHash?: string;
}

/**
 * How a prompt reached its session: one already open in the port, one loaded from the store, or a new one. A session
 * still `unanswered` is new however it was reached, since it may hold none of its instructions.
 */
export type AgentSessionState = 'live' | 'resumed' | 'new';

/** The session a prompt reached, with the moment its work on the artifact last ended and the fingerprint of its system prompt when it was resumed and records them. */
export type OpenedAgentSession = {
  readonly state: AgentSessionState;
  readonly workEndedAt?: string;
  /** The `promptHash` the resumed session's binding records. */
  readonly promptHash?: string;
};
