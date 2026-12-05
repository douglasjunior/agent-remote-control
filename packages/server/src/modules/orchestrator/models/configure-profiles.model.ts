import type { Refused } from '@agent-remote-control/protocol/server-message';


export type ConfigureProfilesInput = {
  readonly conversationId: string;
  /** Every role when omitted. */
  readonly roles?: readonly string[];
  readonly agentId: string;
  readonly modelId?: string;
  readonly effortId?: string;
};

export type ConfigureProfilesResult = { readonly ok: true } | Refused;

/** `squad`: the default squad was applied to a conversation without settings. */
export type ConversationSettingsStatus = 'configured' | 'inherited' | 'squad' | 'missing';
