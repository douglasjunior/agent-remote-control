import type { ConversationSummary } from '@agent-remote-control/protocol/conversation';
import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';


export interface IConversationStorePort {
  /** Most recently updated first. A flagged draft is left out. */
  list(): Promise<readonly ConversationSummary[]>;
  /** `draft` flags a conversation made for the attachments of a first message: `list` leaves it out until `clearDraft`. */
  create(draft?: boolean): Promise<ConversationSummary>;
  /** Changes the title only: a rename is not activity, so the conversation keeps its place in the list. */
  rename(id: string, title: string): Promise<ConversationSummary>;
  /** Stamps `archivedAt`, or clears it with `archived: false`, without moving the conversation in the list. */
  archive(id: string, archived: boolean): Promise<ConversationSummary>;
  /** Marks activity, moving the conversation to the top of the list. */
  touch(id: string): Promise<ConversationSummary>;
  exists(id: string): Promise<boolean>;
  /** Whether the conversation is a flagged draft. */
  isDraft(id: string): Promise<boolean>;
  /** Clears the flag, as the first message of the conversation is taken; false when the conversation no longer exists. Atomic with `deleteDraft`: one of them wins. */
  clearDraft(id: string): Promise<boolean>;
  /**
   * Deletes the conversation when it is a flagged draft that nothing else belongs to (no agent settings, session, work
   * or board) and says whether it did.
   */
  deleteDraft(id: string): Promise<boolean>;
  /** The ids that `deleteDraft` would delete among the drafts created before `cutoff`, an ISO timestamp. */
  draftsCreatedBefore(cutoff: string): Promise<readonly string[]>;
  history(id: string): Promise<readonly ConversationEntry[]>;
  /** Replaces the entry with the same `id` in place, or appends it, and returns its position in the history. */
  upsertEntry(id: string, entry: ConversationEntry): Promise<number>;
  /** Persists the pending changes of a conversation immediately. */
  flush(id: string): Promise<void>;
}

export const IConversationStorePort = Symbol('IConversationStorePort');
