import type { MessageParams } from '@agent-remote-control/protocol/message-text';

import type { AgentUsage } from '../../agent/ports/agent.port.js';

import type { TurnAgentInfo } from './turn-agent-info.model.js';


/** `steered`: the message joined the turn already running, steered into its CEO prompt or read with a later one; that turn's result answers it. */
export type TurnStatus = 'completed' | 'cancelled' | 'failed' | 'steered';

export type TurnResult = {
  response: string;
  status: TurnStatus;
  usage?: AgentUsage;
  errorMessage?: string;
  /** The code and parameters of `errorMessage` when the server wrote it. */
  errorCode?: string;
  errorParams?: MessageParams;
  agentInfo?: TurnAgentInfo;
  attachments?: readonly string[];
};
