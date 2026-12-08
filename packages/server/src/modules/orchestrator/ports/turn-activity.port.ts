/**
 * How many conversations have an agent turn running, whatever channel started it: the agent work stopping the server
 * interrupts. A turn runs from its admission, once the audio of its message is transcribed, until it ends answered,
 * failed or cancelled, so the count includes a turn waiting for its delegated agents, for the user's answers to agent
 * questions or for the retry of a failed prompt. Messages that join a running turn, turns waiting to resume work and
 * shell commands add nothing.
 */
export interface ITurnActivityPort {
  runningTurns(): number;
  /** Called with the new count each time it changes. Returns the unsubscribe function. */
  onRunningTurnsChange(listener: (runningTurns: number) => void): () => void;
}

export const ITurnActivityPort = Symbol('ITurnActivityPort');
