import type { IAgentPort } from '../../agent/ports/agent.port.js';

import type { ActiveTurn } from './active-turn.model.js';
import type { DelegationControl } from './delegation-control.model.js';
import type { TurnAgentInfo } from './turn-agent-info.model.js';


export interface ActiveDelegation {
  /** The id that holds its artifact on the board. */
  readonly delegationId: string;
  readonly role: string;
  /** What the conversation keeps the agent under: its role, or its role and task when several agents of the role may work at once. */
  readonly slot?: string;
  readonly roleName: string;
  readonly agentInfo: TurnAgentInfo;
  readonly projectName: string | null;
  /** The artifact the agent holds while it runs. */
  readonly artifactId: string | null;
  /** The summary of the last instruction the agent received. */
  readonly summary: string;
  /** The task as first delegated; the instructions sent since are in `control.updates`. */
  readonly taskSpec: string;
  readonly cwd: string;
  /** The task folder the agent works in, which `cwd` is; absent when it works in the project folder. */
  readonly taskFolder?: string;
  readonly startedAt: number;
  readonly agentPort: IAgentPort;
  readonly turn: ActiveTurn;
  readonly control: DelegationControl;
  /** Ends the work before it finishes, without ending the turn: the CEO receives `reason` as the agent's result. */
  stop(reason: string): Promise<void>;
}
