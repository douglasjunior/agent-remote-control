import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';


export type QuestionEntry = Extract<ConversationEntry, { type: 'question' }>;

/** The questions the user can still answer, in order: the open round, wherever it sits in the history. */
export function openQuestions(entries: readonly ConversationEntry[]): readonly QuestionEntry[] {
  return entries.filter((entry): entry is QuestionEntry => entry.type === 'question' && !entry.closed);
}
