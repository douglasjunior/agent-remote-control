import type { ConversationSummary } from '@agent-remote-control/protocol/conversation';
import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';

import type { IConversationStorePort } from '../ports/conversation-store.port.js';


export class FakeConversationStore implements IConversationStorePort {
  readonly conversations = new Map<string, ConversationSummary>();
  readonly histories = new Map<string, ConversationEntry[]>();
  readonly flushed: string[] = [];
  readonly drafts = new Set<string>();
  /** Conversations that settings, sessions or a board belong to. */
  readonly owned = new Set<string>();
  private counter = 0;

  async list(): Promise<readonly ConversationSummary[]> {
    return [...this.conversations.values()].filter(({ id }) => !this.drafts.has(id)).reverse();
  }

  async create(draft = false): Promise<ConversationSummary> {
    this.counter += 1;
    const summary = this.seed(`web-${this.counter}`);
    if (draft) {
      this.drafts.add(summary.id);
    }
    return summary;
  }

  /** Registers a conversation without going through `create`. */
  seed(id: string, title = 'New conversation', withMessage = false): ConversationSummary {
    const summary: ConversationSummary = {
      id,
      title,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    this.conversations.set(id, summary);
    this.histories.set(id, withMessage ? [{ id: `${id}-message`, at: summary.createdAt, type: 'user_message', text: 'Hello' }] : []);
    return summary;
  }

  async rename(id: string, title: string): Promise<ConversationSummary> {
    return this.update(id, current => ({ ...current, title }));
  }

  async archive(id: string, archived: boolean): Promise<ConversationSummary> {
    return this.update(id, ({ archivedAt: _archivedAt, ...current }) => (archived ? { ...current, archivedAt: '2026-01-03T00:00:00.000Z' } : current));
  }

  async touch(id: string): Promise<ConversationSummary> {
    return this.update(id, current => ({ ...current, updatedAt: '2026-01-02T00:00:00.000Z' }));
  }

  async exists(id: string): Promise<boolean> {
    return this.conversations.has(id);
  }

  async isDraft(id: string): Promise<boolean> {
    return this.drafts.has(id);
  }

  async clearDraft(id: string): Promise<boolean> {
    this.drafts.delete(id);
    return this.conversations.has(id);
  }

  async deleteDraft(id: string): Promise<boolean> {
    if (!this.isDeletable(id)) {
      return false;
    }
    this.conversations.delete(id);
    this.histories.delete(id);
    this.drafts.delete(id);
    return true;
  }

  async draftsCreatedBefore(cutoff: string): Promise<readonly string[]> {
    return [...this.conversations.values()].filter(({ id, createdAt }) => createdAt < cutoff && this.isDeletable(id)).map(({ id }) => id);
  }

  async history(id: string): Promise<readonly ConversationEntry[]> {
    return [...(this.histories.get(id) ?? [])];
  }

  async upsertEntry(id: string, entry: ConversationEntry): Promise<number> {
    const entries = this.histories.get(id) ?? [];
    const position = entries.findIndex(existing => existing.id === entry.id);
    if (position === -1) {
      entries.push(entry);
    } else {
      entries[position] = entry;
    }
    this.histories.set(id, entries);
    return position === -1 ? entries.length - 1 : position;
  }

  async flush(id: string): Promise<void> {
    this.flushed.push(id);
  }

  private isDeletable(id: string): boolean {
    return this.conversations.has(id) && this.drafts.has(id) && !this.owned.has(id);
  }

  private update(id: string, change: (current: ConversationSummary) => ConversationSummary): ConversationSummary {
    const current = this.conversations.get(id);
    if (!current) {
      throw new Error(`Unknown conversation: ${id}`);
    }
    const updated = change(current);
    this.conversations.set(id, updated);
    return updated;
  }
}
